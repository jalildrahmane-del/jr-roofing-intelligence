import { measureRoofPlan } from "./roof-plan-geometry.ts";
/** Import one WGS84 roof outline. Does not infer an approved survey or area. */
export function parseRoofGeoJson(text: string): [number, number][] {
  if (text.length > 100000 || new TextEncoder().encode(text).byteLength > 100000) throw Error('GeoJSON must be at most 100 KB.');
  const input = JSON.parse(text);
  let source=input;
  if(input?.type==='FeatureCollection'){
    if(!Array.isArray(input.features)||input.features.length!==1||input.features[0]?.type!=='Feature'){
      throw Error('A GeoJSON FeatureCollection must contain exactly one roof feature.');
    }
    source=input.features[0];
  }
  const geometry = source?.type === 'Feature' ? source.geometry : source;
  const coordinates=geometry?.type==='MultiPolygon'&&Array.isArray(geometry.coordinates)&&geometry.coordinates.length===1
    ?geometry.coordinates[0]:geometry?.type==='Polygon'?geometry.coordinates:undefined;
  if (input?.crs || source?.crs || geometry?.crs || !Array.isArray(coordinates) || coordinates.length !== 1) {
    throw Error('Select one WGS84 Polygon or single-part MultiPolygon without holes or a custom CRS.');
  }
  const ring = coordinates[0];
  if (!Array.isArray(ring) || ring.length < 4 || ring.length > 501) throw Error('Provide 3–500 boundary points and a closing point.');
  const dimensions=Array.isArray(ring[0])?ring[0].length:0;
  for (const p of ring) {
    if (!Array.isArray(p) || (dimensions!==2&&dimensions!==3) || p.length!==dimensions || !p.every(Number.isFinite) || Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) throw Error('Coordinates must be WGS84 longitude and latitude, with an optional finite elevation on every point.');
  }
  const first = ring[0], last = ring[ring.length - 1];
  if (first.some((value:number,index:number)=>value!==last[index])) throw Error('Polygon ring must be closed.');
  const points = ring.slice(0, -1).map(([lon,lat]):[number,number]=>[lon,lat]);
  if (new Set(points.map(p => p.join(','))).size !== points.length) throw Error('Boundary points must be distinct.');
  const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
  if (Math.max(...xs)-Math.min(...xs)>1 || Math.max(...ys)-Math.min(...ys)>1) throw Error('Select a local roof outline, not a regional or dateline-crossing polygon.');
  // Reuse topology validation in degree coordinates; the result is deliberately discarded.
  const local = points.map(p => ({x:(p[0]-first[0])*100000, y:(p[1]-first[1])*100000}));
  measureRoofPlan(local, {pointA:{x:0,y:0}, pointB:{x:1,y:0}, actualDistanceMetres:1});
  return points;
}

/** North-up degree-coordinate diagram, not a projected map or measurement. */
export function geographicOutline(points: [number, number][]): string {
  const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
  const minX=Math.min(...xs), maxY=Math.max(...ys);
  const width=Math.max(...xs)-minX, height=maxY-Math.min(...ys);
  const scale=260/Math.max(width,height);
  const offsetX=(300-width*scale)/2, offsetY=(300-height*scale)/2;
  return points.map(p=>`${offsetX+(p[0]-minX)*scale},${offsetY+(maxY-p[1])*scale}`).join(' ');
}

/** Export only validated geometry, never untrusted imported properties. */
export function roofGeoJsonExport(points: [number, number][]): string {
  const geometry = {type:'Polygon',coordinates:[[...points,points[0]]]};
  parseRoofGeoJson(JSON.stringify(geometry));
  return JSON.stringify({type:'Feature',properties:{status:'preliminary-unverified',limitations:'Imported outline only; independently verify location and geometry. Not an approved survey or measured quantity.'},geometry},null,2);
}

/** Ordered WGS84 vertices only; no measured or approved quantities. */
export function roofGeographicCsv(points: [number, number][]): string {
 const validated=parseRoofGeoJson(roofGeoJsonExport(points));
 return ['vertex,longitude_degrees,latitude_degrees,crs,status',...validated.map((p,i)=>`${i+1},${p[0]},${p[1]},EPSG:4326,preliminary-unverified`)].join('\r\n')+'\r\n';
}

/** Preliminary spherical horizontal distances, not slope lengths or approved quantities.
 * Haversine model and mean radius: https://turfjs.org/docs/api/distance
 * https://turfjs.org/docs/api/constants/earthRadius
 */
/** Approximate great-circle distance between two validated WGS84 coordinates. */
export function geographicPointDistance(a:[number,number],b:[number,number]):number {
 const rad=Math.PI/180,radius=6371008.8;
 const h=Math.sin((b[1]-a[1])*rad/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin((b[0]-a[0])*rad/2)**2;
 const clamped=Math.max(0,Math.min(1,h));
 return 2*radius*Math.atan2(Math.sqrt(clamped),Math.sqrt(1-clamped));
}

export function geographicDistances(points: [number, number][]) {
 const valid=parseRoofGeoJson(roofGeoJsonExport(points));
 const edges=valid.map((a,i)=>({from:i+1,to:(i+1)%valid.length+1,metres:geographicPointDistance(a,valid[(i+1)%valid.length])}));
 return {edges,perimeterMetres:edges.reduce((sum,edge)=>sum+edge.metres,0)};
}

/** Initial great-circle bearing from one validated WGS84 point to another. */
export function geographicPointBearing(a:[number,number],b:[number,number]):number {
 const rad=Math.PI/180,delta=(b[0]-a[0])*rad;
 const y=Math.sin(delta)*Math.cos(b[1]*rad);
 const x=Math.cos(a[1]*rad)*Math.sin(b[1]*rad)-Math.sin(a[1]*rad)*Math.cos(b[1]*rad)*Math.cos(delta);
 return (Math.atan2(y,x)/rad+360)%360;
}

/** Initial great-circle bearings clockwise from true north, not magnetic headings. */
export function geographicBearings(points:[number,number][]) {
 const valid=parseRoofGeoJson(roofGeoJsonExport(points));
 return valid.map((a,i)=>({from:i+1,to:(i+1)%valid.length+1,degrees:geographicPointBearing(a,valid[(i+1)%valid.length])}));
}

/** Self-contained preliminary record for independent review, not estimate adoption. */
export function geographicDistanceRecord(points: [number,number][]): string {
 const geometry=JSON.parse(roofGeoJsonExport(points)).geometry;
 return JSON.stringify({format:'jr-geographic-distances',version:1,status:'preliminary-unverified',crs:'EPSG:4326',coordinateOrder:'longitude,latitude',units:'metres',method:{name:'spherical-haversine',earthRadiusMetres:6371008.8},limitations:'Horizontal spherical estimates only. No slope, elevation or area. Independently verify coordinates and distances before estimating or construction.',geometry,...geographicDistances(points)},null,2);
}

/** Approximate spherical footprint area (Chamberlain–Duquette boundary sum).
 * Method reference: https://github.com/Turfjs/turf/blob/master/packages/turf-area/index.ts
 * Local validated rings only; not ellipsoidal, sloped or approved roof quantities.
 */
export function geographicArea(points: [number,number][]): number {
 const ring=parseRoofGeoJson(roofGeoJsonExport(points));
 const radians=Math.PI/180;
 // Subtract a fixed latitude sine to reduce cancellation for small roof outlines.
 // Its closed-ring integral is zero, so it does not change the boundary sum.
 const baseline=Math.sin(ring[0][1]*radians);
 const integral=ring.reduce((sum,a,i)=>{
  const b=ring[(i+1)%ring.length];
  return sum+(b[0]-a[0])*radians*((Math.sin(a[1]*radians)-baseline)+(Math.sin(b[1]*radians)-baseline))/2;
 },0);
 return Math.abs(integral)*6371008.8**2;
}

type MeasurementImageReference={sha256:string;bounds:GeographicImageBounds};
function measurementImageReference(points:[number,number][],image?:MeasurementImageReference){
 if(!image)return undefined;
 if(!/^[a-f0-9]{64}$/.test(image.sha256))throw Error('Invalid image fingerprint.');
 const {west,south,east,north}=image.bounds;
 const bounds={west,south,east,north};
 geographicImageFrame(points,bounds);
 return {sha256:image.sha256,bounds,orientation:'north-up',status:'preliminary-unverified',
  limitations:'Identifies the displayed local image bytes and asserted bounds only. Does not verify source, date, rights or alignment.'};
}

/** Current geometry plus reproducible preliminary measurements; never approval evidence. */
export function geographicMeasurementRecord(points: [number,number][],image?:MeasurementImageReference): string {
 const geometry=JSON.parse(roofGeoJsonExport(points)).geometry;
 const referenceImage=measurementImageReference(points,image);
 return JSON.stringify({format:'jr-geographic-measurements',version:1,status:'preliminary-unverified',crs:'EPSG:4326',coordinateOrder:'longitude,latitude',
  methods:{bearing:'spherical-initial-true-north',distance:'spherical-haversine',area:'spherical-chamberlain-duquette',footprintExtents:'local-spherical-equirectangular-mid-latitude',earthRadiusMetres:6371008.8},
  units:{distance:'metres',area:'square-metres',bearing:'degrees-clockwise-from-true-north'},
  limitations:'Approximate horizontal footprint and distances; initial true-north bearings are not magnetic headings. North-aligned extents describe the enclosing box; they are not roof edge lengths. No slope, elevation, openings or waste allowance. Not adopted into estimate quantities. Independently verify location, geometry and measurements before estimating or construction.',
  geometry,referenceImage,northAlignedFootprintExtents:geographicFootprintExtents(points),bearings:geographicBearings(points),footprintAreaSquareMetres:geographicArea(points),...geographicDistances(points)},null,2);
}

/** North-up local spherical equirectangular preview at the boundary's mid-latitude.
 * https://proj.org/en/stable/operations/projections/eqc.html (spherical forward formulas)
 * Common radius/radian scale cancels when fitting the viewport. Display only.
 */
export function geographicProjectedOutline(points: [number,number][]): string {
 const valid=parseRoofGeoJson(roofGeoJsonExport(points));
 return projectOutlinePoints(valid);
}

function projectOutlinePoints(points:[number,number][]):string {
 const latitudes=points.map(p=>p[1]);
 const minLatitude=Math.min(...latitudes),maxLatitude=Math.max(...latitudes);
 const longitudeScale=Math.cos((minLatitude+maxLatitude)/2*Math.PI/180);
 const originLongitude=points[0][0];
 return geographicOutline(points.map(([longitude,latitude])=>[(longitude-originLongitude)*longitudeScale,latitude-minLatitude]));
}

/** Compare two validated outlines using one local projection and scale. */
export function geographicOutlineComparison(saved:[number,number][],working:[number,number][]){
 const first=parseRoofGeoJson(roofGeoJsonExport(saved)),second=parseRoofGeoJson(roofGeoJsonExport(working));
 const combined=[...first,...second],xs=combined.map(p=>p[0]),ys=combined.map(p=>p[1]);
 if(Math.max(...xs)-Math.min(...xs)>1||Math.max(...ys)-Math.min(...ys)>1)return null;
 const coordinates=projectOutlinePoints(combined).split(' ');
 return {saved:coordinates.slice(0,first.length).join(' '),working:coordinates.slice(first.length).join(' ')};
}

/** Snapshot both boundaries for review without changing either revision. */
export function geographicRevisionReviewRecord(saved:[number,number][],working:[number,number][]){
 const snapshot=(points:[number,number][])=>({
  geometry:JSON.parse(roofGeoJsonExport(points)).geometry,
  footprintAreaSquareMetres:geographicArea(points),
  perimeterMetres:geographicDistances(points).perimeterMetres,
  cornerCount:points.length,
 });
 const before=snapshot(saved),after=snapshot(working);
 return {
  format:'jr-geographic-revision-review',version:1,status:'preliminary-unverified',
  crs:'EPSG:4326',coordinateOrder:'longitude,latitude',
  methods:{distance:'spherical-haversine',area:'spherical-chamberlain-duquette',earthRadiusMetres:6371008.8},
  saved:before,working:after,
  change:{
   footprintAreaSquareMetres:after.footprintAreaSquareMetres-before.footprintAreaSquareMetres,
   perimeterMetres:after.perimeterMetres-before.perimeterMetres,
   cornerCount:after.cornerCount-before.cornerCount,
  },
  limitations:'Horizontal comparison only. The working outline is unsaved and this record does not approve or update a survey, estimate or revision.',
 };
}

/** Share the same-scale revision comparison without embedding reference imagery. */
export function geographicRevisionReviewSvg(saved:[number,number][],working:[number,number][]){
 const drawing=geographicOutlineComparison(saved,working);
 if(!drawing)throw Error('The outlines are too far apart to compare in one local map view.');
 const review=geographicRevisionReviewRecord(saved,working);
 const change=(value:number)=>`${value>0?'+':''}${value.toFixed(2)}`;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="740" viewBox="0 0 300 370" role="img" aria-labelledby="title">
<title id="title">Preliminary roof revision comparison</title>
<metadata>${JSON.stringify(review)}</metadata>
<rect width="300" height="370" fill="white"/>
<polygon aria-label="Working outline" points="${drawing.working}" fill="#dcefe7" stroke="#246b54" stroke-width="2"/>
<polygon aria-label="Saved outline" points="${drawing.saved}" fill="none" stroke="#304b6b" stroke-width="2" stroke-dasharray="5 4"/>
<g font-family="sans-serif" fill="#172c42">
<text x="10" y="308" font-size="10">Dashed: saved outline. Solid: working outline.</text>
<text x="10" y="326" font-size="9">Footprint change: ${change(review.change.footprintAreaSquareMetres)} m²</text>
<text x="10" y="342" font-size="9">Perimeter change: ${change(review.change.perimeterMetres)} m</text>
<text x="10" y="358" font-size="8">Preliminary horizontal comparison. Not approved for construction.</text>
</g></svg>`;
}

export type GeographicImageBounds={west:number;south:number;east:number;north:number};
/** Align an already north-up WGS84 rectangular raster to the local outline viewport. */
export function geographicImageFrame(points:[number,number][],bounds:GeographicImageBounds) {
 const valid=parseRoofGeoJson(roofGeoJsonExport(points));
 const {west,south,east,north}=bounds;
 if(![west,south,east,north].every(Number.isFinite)||west < -180||east>180||south < -90||north>90||west>=east||south>=north||east-west>1||north-south>1)throw Error('Provide valid local WGS84 image bounds (at most one degree in each direction).');
 if(valid.some(([x,y])=>x<west||x>east||y<south||y>north))throw Error('The image bounds must contain the entire current roof outline.');
 const xs=valid.map(p=>p[0]),ys=valid.map(p=>p[1]);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const correction=Math.cos((minY+maxY)/2*Math.PI/180);
 const width=(maxX-minX)*correction,height=maxY-minY,scale=260/Math.max(width,height);
 return {x:(300-width*scale)/2+(west-minX)*correction*scale,y:(300-height*scale)/2+(maxY-north)*scale,width:(east-west)*correction*scale,height:(north-south)*scale};
}

/** Spreadsheet review export; numeric values retain precision and carry explicit limitations. */
export function geographicMeasurementCsv(points: [number,number][]): string {
 const valid=parseRoofGeoJson(roofGeoJsonExport(points));
 const distances=geographicDistances(valid),bearings=geographicBearings(valid);
 const common=['EPSG:4326','preliminary-unverified',6371008.8,'Horizontal approximation only; no slope elevation openings or waste; not adopted into estimates; independently verify before use'];
 const rows:(string|number)[][]=[['measurement','from_vertex','to_vertex','from_longitude_degrees','from_latitude_degrees','to_longitude_degrees','to_latitude_degrees','value','unit','method','crs','status','earth_radius_metres','limitations','initial_bearing_degrees_true','bearing_unit','bearing_method']];
 for(const edge of distances.edges){
  rows.push(['edge',edge.from,edge.to,...valid[edge.from-1],...valid[edge.to-1],edge.metres,'m','spherical-haversine',...common,bearings[edge.from-1].degrees,'degrees-clockwise-from-true-north','spherical-initial-true-north']);
 }
 rows.push(['perimeter','','','','','','',distances.perimeterMetres,'m','spherical-haversine',...common,'','','']);
 rows.push(['footprint_area','','','','','','',geographicArea(valid),'m2','spherical-chamberlain-duquette',...common,'','','']);
 const {eastWestMetres,northSouthMetres}=geographicFootprintExtents(valid);
 const extentContext=[...common.slice(0,3),common[3]+'; enclosing box dimension and not a roof edge'];
 rows.push(['footprint_extent_east_west','','','','','','',eastWestMetres,'m','local-spherical-equirectangular-mid-latitude',...extentContext,'','','']);
 rows.push(['footprint_extent_north_south','','','','','','',northSouthMetres,'m','local-spherical-equirectangular-mid-latitude',...extentContext,'','','']);
 return rows.map(row=>row.join(',')).join('\r\n')+'\r\n';
}

/** Split a local coordinate edge; this is a tracing aid, not a surveyed point. */
export function insertGeographicMidpoint(points:[number,number][],index:number):[number,number][] {
 const valid=parseRoofGeoJson(roofGeoJsonExport(points));
 if(!Number.isInteger(index)||index<0||index>=valid.length)throw Error('Select a valid geographic vertex.');
 if(valid.length>=500)throw Error('A geographic boundary can contain at most 500 vertices.');
 const a=valid[index],b=valid[(index+1)%valid.length];
 const midpoint:[number,number]=[a[0]+(b[0]-a[0])/2,a[1]+(b[1]-a[1])/2];
 return parseRoofGeoJson(roofGeoJsonExport([...valid.slice(0,index+1),midpoint,...valid.slice(index+1)]));
}

export const MAX_GEOGRAPHIC_IMPORT_BYTES=256000;

/** Reopen exported review geometry without trusting saved measurements or approval claims. */
export function parseGeographicImport(text:string):[number,number][] {
 if(text.length>MAX_GEOGRAPHIC_IMPORT_BYTES||new TextEncoder().encode(text).byteLength>MAX_GEOGRAPHIC_IMPORT_BYTES)throw Error('Geographic import must be at most 256 KB.');
 const input=JSON.parse(text);
 if(input?.format==='jr-geographic-revision-review'){
  if(input.version!==1||input.crs!=='EPSG:4326'||input.coordinateOrder!=='longitude,latitude'||input.status!=='preliminary-unverified')throw Error('Select a version 1 preliminary WGS84 revision comparison.');
  return parseRoofGeoJson(JSON.stringify(input.working?.geometry??null));
 }
 if(input?.format==='jr-geographic-span-review'){
  if(input.version!==1||input.crs!=='EPSG:4326'||input.coordinateOrder!=='longitude,latitude'||input.status!=='preliminary-unverified')throw Error('Select a version 1 preliminary WGS84 span review record.');
  return parseRoofGeoJson(JSON.stringify(input.boundary));
 }
 if(input?.format==='jr-geographic-pitch-preview'){
  if(input.version!==1||input.crs!=='EPSG:4326'||input.coordinateOrder!=='longitude,latitude'||input.status!=='preliminary-unverified')throw Error('Select a version 1 preliminary WGS84 pitch preview record.');
  return parseRoofGeoJson(JSON.stringify(input.boundary));
 }
 if(input?.format==='jr-geographic-measurements'){
  if(input.version!==1||input.crs!=='EPSG:4326'||input.coordinateOrder!=='longitude,latitude'||input.status!=='preliminary-unverified')throw Error('Select a version 1 preliminary WGS84 geographic measurement record.');
  return parseRoofGeoJson(JSON.stringify(input.geometry));
 }
 return parseRoofGeoJson(text);
}

/** Standalone review illustration with numeric-only geometry; no imagery or approval claims. */
export function geographicOutlineSvg(points:[number,number][],options:{showEdgeLengths?:boolean;showFootprintBounds?:boolean;image?:MeasurementImageReference;span?:{fromIndex:number;toIndex:number}}={}):string {
 const valid=parseRoofGeoJson(roofGeoJsonExport(points));
 const referenceImage=measurementImageReference(valid,options.image);
 const height=referenceImage?374:360;
 const outline=geographicProjectedOutline(valid),distances=geographicDistances(valid);
 const edgeLabels=options.showEdgeLengths?`<g aria-label="Preliminary edge length labels">${outline.split(' ').map((coordinate,i,vertices)=>{
  const [x,y]=coordinate.split(',').map(Number),[nx,ny]=vertices[(i+1)%vertices.length].split(',').map(Number),edge=distances.edges[i];
  return `<text x="${(x+nx)/2}" y="${(y+ny)/2-5}" text-anchor="${(x+nx)/2<60?'start':(x+nx)/2>240?'end':'middle'}" font-size="7" stroke="white" stroke-width="2" paint-order="stroke">${edge.from}→${edge.to}: ~${edge.metres.toFixed(2)} m</text>`;
 }).join('')}</g>`:'';
 const bounds=options.showFootprintBounds?(()=>{
  const vertices=outline.split(' ').map(pair=>pair.split(',').map(Number));
  const xs=vertices.map(v=>v[0]),ys=vertices.map(v=>v[1]);
  const x=Math.min(...xs),y=Math.min(...ys);
  const {eastWestMetres,northSouthMetres}=geographicFootprintExtents(valid);
  return {
   overlay:`<rect aria-label="North-aligned footprint bounds" x="${x}" y="${y}" width="${Math.max(...xs)-x}" height="${Math.max(...ys)-y}" fill="none" stroke="#6546a0" stroke-width="1.5" stroke-dasharray="5 3"/>`,
   readout:`<text x="10" y="357" font-size="7">Approximate bounds: ${eastWestMetres.toFixed(2)} m E–W × ${northSouthMetres.toFixed(2)} m N–S</text>`,
  };
 })():null;
 const span=options.span?geographicSpanReviewRecord(valid,options.span.fromIndex,options.span.toIndex):null;
 const spanOverlay=span?(()=>{
  const vertices=outline.split(' ').map(pair=>pair.split(',').map(Number));
  const [x1,y1]=vertices[span.from.corner-1],[x2,y2]=vertices[span.to.corner-1];
  return `<line aria-label="Preliminary measured span" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1c6651" stroke-width="2.5" stroke-dasharray="5 3"/>`;
 })():'';
 const spanSummary=span?`<text x="10" y="305" font-size="8">Preliminary span ${span.from.corner} → ${span.to.corner}: ~${span.horizontalDistanceMetres.toFixed(2)} m horizontal · ${((Math.round(span.initialBearingDegreesTrue*10)%3600)/10).toFixed(1)}° true</text>`:'<text x="10" y="305" font-size="9">Preliminary geographic roof boundary</text>';
 const labels=outline.split(' ').map((coordinate,i)=>{
  const [x,y]=coordinate.split(',').map(Number);
  return `<circle cx="${x}" cy="${y}" r="2" fill="#304b6b"/><text x="${x+4}" y="${y-4}" font-size="7">${i+1}</text>`;
 }).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="${height*2}" viewBox="0 0 300 ${height}" role="img" aria-labelledby="title description">
<title id="title">Preliminary geographic roof boundary</title>
<desc id="description">North-up local projected outline. Unverified horizontal measurements; no imagery. Do not measure from this drawing or use it for construction.</desc>
<metadata>${JSON.stringify({status:'preliminary-unverified',crs:'EPSG:4326',coordinateOrder:'longitude,latitude',geometry:JSON.parse(roofGeoJsonExport(valid)).geometry,referenceImage})}</metadata>
<rect width="300" height="${height}" fill="white"/>
<g fill="#172c42" font-family="sans-serif"><polygon points="${outline}" fill="#d6e6f2" stroke="#304b6b" stroke-width="1"/>${bounds?.overlay??''}${spanOverlay}${labels}${edgeLabels}
<text x="285" y="12" font-size="8">N ↑</text>
${spanSummary}
<text x="10" y="319" font-size="7">Horizontal footprint: ~${geographicArea(valid).toFixed(2)} m² · Perimeter: ~${distances.perimeterMetres.toFixed(2)} m</text>
<text x="10" y="332" font-size="7">North-up local projection. No slope, openings or waste allowance.</text>
<text x="10" y="345" font-size="7">Unverified. Do not measure from drawing or use for construction.</text>${bounds?.readout??''}${referenceImage?`<text x="10" y="369" font-size="7">Reference image SHA-256 prefix: ${referenceImage.sha256.slice(0,12)} (unverified)</text>`:''}</g></svg>`;
}

/** Convert a point in the 300-unit outline projection back to WGS84 coordinates. */
export function geographicCoordinateAt(points:[number,number][],x:number,y:number):[number,number] {
 return geographicCoordinateLookup(points)(x,y);
}

/** Validate the boundary once for repeated viewport lookups. */
export function geographicCoordinateLookup(points:[number,number][]) {
 const valid=parseRoofGeoJson(roofGeoJsonExport(points));
 const xs=valid.map(p=>p[0]),ys=valid.map(p=>p[1]);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const correction=Math.cos((minY+maxY)/2*Math.PI/180);
 const width=(maxX-minX)*correction,height=maxY-minY,scale=260/Math.max(width,height);
 return (x:number,y:number):[number,number]=>{
  if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Select a finite map position.');
  const longitude=minX+(x-(300-width*scale)/2)/scale/correction;
  const latitude=maxY-(y-(300-height*scale)/2)/scale;
  if(!Number.isFinite(longitude)||!Number.isFinite(latitude)||Math.abs(longitude)>180||Math.abs(latitude)>90)throw Error('Map position is outside WGS84 bounds.');
  return [longitude,latitude];
 };
}

/** Gross surface area assuming this entire footprint has one user-supplied pitch. */
export function geographicSinglePitchArea(horizontalAreaM2:number,pitchDegrees:number):number {
 if(!Number.isFinite(horizontalAreaM2)||horizontalAreaM2<=0||
    !Number.isFinite(pitchDegrees)||pitchDegrees<0||pitchDegrees>=90) {
  throw new Error('Enter a positive horizontal area and a pitch from 0 to less than 90 degrees.');
 }
 const area=horizontalAreaM2/Math.cos(pitchDegrees*Math.PI/180);
 if(!Number.isFinite(area))throw new Error('The calculated surface area is out of range.');
 return area;
}

/** Gross area for a uniform percentage grade (100 × rise / horizontal run). */
export function geographicSingleGradeArea(horizontalAreaM2:number,gradePercent:number):number {
 if(!Number.isFinite(horizontalAreaM2)||horizontalAreaM2<=0||
    !Number.isFinite(gradePercent)||gradePercent<0) {
  throw new Error('Enter a positive horizontal area and a non-negative percentage grade.');
 }
 const area=horizontalAreaM2*Math.hypot(1,gradePercent/100);
 if(!Number.isFinite(area))throw new Error('The calculated surface area is out of range.');
 return area;
}

export type GeographicPitchUnit='degrees'|'percent'|'rise-per-12';

export function geographicAssumedPitchArea(horizontalAreaM2:number,unit:GeographicPitchUnit,value:number):number {
 if(unit==='degrees')return geographicSinglePitchArea(horizontalAreaM2,value);
 if(unit==='percent')return geographicSingleGradeArea(horizontalAreaM2,value);
 if(unit!=='rise-per-12'||!Number.isFinite(value)||value<0||!Number.isFinite(horizontalAreaM2)||horizontalAreaM2<=0)throw Error('Invalid assumed pitch.');
 const area=horizontalAreaM2*Math.hypot(1,value/12);
 if(!Number.isFinite(area))throw Error('The calculated surface area is out of range.');
 return area;
}

export function geographicWasteAdjustedArea(netAreaM2:number,wastePercent:number):number {
 const adjusted=netAreaM2*(1+wastePercent/100);
 if(!Number.isFinite(netAreaM2)||netAreaM2<0||!Number.isFinite(wastePercent)||wastePercent<0||wastePercent>100||!Number.isFinite(adjusted))throw Error('Invalid waste allowance or surface area.');
 return adjusted;
}

export function geographicPitchPreviewRecord(points:[number,number][],unit:GeographicPitchUnit,value:number,openingSurfaceAreaM2?:number,wasteAllowancePercent?:number,image?:MeasurementImageReference) {
 const outline=roofGeoJsonExport(points);
 const validated=parseRoofGeoJson(outline);
 const horizontalAreaM2=geographicArea(validated);
 const grossSurfaceAreaM2=geographicAssumedPitchArea(horizontalAreaM2,unit,value);
 if(openingSurfaceAreaM2!==undefined&&(!Number.isFinite(openingSurfaceAreaM2)||openingSurfaceAreaM2<0||openingSurfaceAreaM2>grossSurfaceAreaM2))throw Error('Opening area must be between zero and gross roof surface.');

 const areaIncludingWasteM2=wasteAllowancePercent===undefined?undefined:geographicWasteAdjustedArea(grossSurfaceAreaM2-(openingSurfaceAreaM2??0),wasteAllowancePercent);
 return {
  format:'jr-geographic-pitch-preview',version:1,status:'preliminary-unverified',
  crs:'EPSG:4326',coordinateOrder:'longitude,latitude',boundary:JSON.parse(outline),referenceImage:measurementImageReference(validated,image),
  assumedPitch:{unit,value},horizontalAreaM2,grossSurfaceAreaM2,
  ...(openingSurfaceAreaM2===undefined?{}:{openingSurfaceAreaM2,netSurfaceAreaM2:grossSurfaceAreaM2-openingSurfaceAreaM2}),
  ...(wasteAllowancePercent===undefined?{}:{wasteAllowancePercent,areaIncludingWasteM2}),
  method:'Spherical horizontal footprint adjusted for one uniform pitch.',
  limitations:['User-supplied pitch; no independent verification.','Gross area is before deductions; any net area subtracts only the user-entered roof-plane openings. Any waste-adjusted area uses only the entered allowance and excludes product coverage and pack rounding.','Not approved for estimating or construction.'],
 };
}

/** Approximate horizontal dimensions of a north-aligned box around the outline. */
export function geographicFootprintExtents(points:[number,number][]) {
 const valid=parseRoofGeoJson(roofGeoJsonExport(points));
 const xs=valid.map(p=>p[0]),ys=valid.map(p=>p[1]);
 const south=Math.min(...ys),north=Math.max(...ys);
 const width=(Math.max(...xs)-Math.min(...xs))*Math.cos((south+north)*Math.PI/360);
 const metresPerDegree=Math.PI/180*6371008.8;
 return {eastWestMetres:width*metresPerDegree,northSouthMetres:(north-south)*metresPerDegree};
}

/** Ground scale of the local spherical preview, not a survey calibration. */
export function geographicPreviewMetresPerUnit(points:[number,number][]):number {
 const {eastWestMetres,northSouthMetres}=geographicFootprintExtents(points);
 return Math.max(eastWestMetres,northSouthMetres)/260;
}

/** Standalone preliminary evidence for a selected corner span. */
export function geographicSpanReviewRecord(points:[number,number][],fromIndex:number,toIndex:number,image?:MeasurementImageReference) {
 const boundary=roofGeoJsonExport(points),valid=parseRoofGeoJson(boundary);
 if(!Number.isInteger(fromIndex)||!Number.isInteger(toIndex)||!valid[fromIndex]||!valid[toIndex]||fromIndex===toIndex)throw Error('Select two different roof corners.');
 const a=valid[fromIndex],b=valid[toIndex];
 return {
  format:'jr-geographic-span-review',version:1,status:'preliminary-unverified',
  crs:'EPSG:4326',coordinateOrder:'longitude,latitude',boundary:JSON.parse(boundary),referenceImage:measurementImageReference(valid,image),
  from:{corner:fromIndex+1,coordinate:a},to:{corner:toIndex+1,coordinate:b},
  horizontalDistanceMetres:geographicPointDistance(a,b),initialBearingDegreesTrue:geographicPointBearing(a,b),
  method:'Spherical great-circle distance and initial true bearing.',
  limitations:'Approximate horizontal span only. Excludes slope and elevation. Not approved for estimating or construction.',
 };
}

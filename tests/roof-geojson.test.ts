import {geographicCoordinateAt} from '../src/roof-geojson.ts';
import {geographicOutlineSvg} from '../src/roof-geojson.ts';
import {geographicBearings} from '../src/roof-geojson.ts';
import {parseGeographicImport} from '../src/roof-geojson.ts';
import {geographicMeasurementCsv, insertGeographicMidpoint} from '../src/roof-geojson.ts';
import test from 'node:test';import assert from 'node:assert/strict';import {parseRoofGeoJson, roofGeoJsonExport, geographicOutline, roofGeographicCsv, geographicDistances, geographicDistanceRecord, geographicArea, geographicMeasurementRecord, geographicProjectedOutline, geographicImageFrame} from '../src/roof-geojson.ts';
const polygon={type:'Polygon',coordinates:[[[-0.4,51.8],[-0.399,51.8],[-0.399,51.801],[-0.4,51.8]]]};
test('reads polygon and feature without trusting arbitrary properties',()=>{
 assert.equal(parseRoofGeoJson(JSON.stringify(polygon)).length,3);
 assert.deepEqual(parseRoofGeoJson(JSON.stringify({type:'Feature',geometry:polygon,properties:{area:999}})),polygon.coordinates[0].slice(0,-1));
});
test('imports a single roof from a GIS feature collection without trusting metadata',()=>{
 const feature={type:'Feature',geometry:polygon,properties:{approved:true,area:999}};
 const collection={type:'FeatureCollection',features:[feature]};
 const points=polygon.coordinates[0].slice(0,-1);
 assert.deepEqual(parseGeographicImport(JSON.stringify(collection)),points);
 for(const features of [[],[feature,feature],[polygon],[{...feature,geometry:null}]]){
  assert.throws(()=>parseGeographicImport(JSON.stringify({...collection,features})));
 }
 for(const value of [{...collection,crs:{}},{...collection,features:[{...feature,crs:{}}]}]){
  assert.throws(()=>parseGeographicImport(JSON.stringify(value)),/custom CRS/);
 }
});
test('normalises single-part GIS MultiPolygons without choosing among parts or holes',()=>{
 const multi={type:'MultiPolygon',coordinates:[polygon.coordinates]};
 const feature={type:'Feature',geometry:multi,properties:{approved:true}};
 const expected=polygon.coordinates[0].slice(0,-1);
 for(const value of [multi,feature,{type:'FeatureCollection',features:[feature]}]){
  const points=parseGeographicImport(JSON.stringify(value));
  assert.deepEqual(points,expected);
  assert.deepEqual(JSON.parse(roofGeoJsonExport(points)).geometry,polygon);
 }
 for(const coordinates of [[],[polygon.coordinates,polygon.coordinates],[[...polygon.coordinates,...polygon.coordinates]],[null]]){
  assert.throws(()=>parseGeographicImport(JSON.stringify({...multi,coordinates})));
 }
});
test('imports uniformly 3D WGS84 rings as horizontal outlines',()=>{
 const ring=polygon.coordinates[0].map(([lon,lat],index)=>[lon,lat,index===3?20:20+index]);
 const input={...polygon,coordinates:[ring]};
 const points=parseGeographicImport(JSON.stringify(input));
 assert.deepEqual(points,polygon.coordinates[0].slice(0,-1));
 assert.deepEqual(JSON.parse(roofGeoJsonExport(points)).geometry,polygon);
 for(const replacement of [[-0.4,51.8,21],[-0.4,51.8],[-0.4,51.8,null],[-0.4,51.8,20,1]]){
  assert.throws(()=>parseGeographicImport(JSON.stringify({...input,coordinates:[[...ring.slice(0,-1),replacement]]})));
 }
 const verticalDuplicate=[ring[0],[-0.4,51.8,30],...ring.slice(1)];
 assert.throws(()=>parseGeographicImport(JSON.stringify({...input,coordinates:[verticalDuplicate]})),/distinct/);
});
test('rejects unclosed, invalid, oversized and unsupported geographic outlines',()=>{
 for(const p of [{type:'Point',coordinates:[0,0]},{...polygon,crs:{}},{...polygon,coordinates:[polygon.coordinates[0],polygon.coordinates[0]]},{...polygon,coordinates:[[[0,91],[1,0],[0,0],[0,91]]]}, {...polygon,coordinates:[polygon.coordinates[0].slice(0,-1)]}])assert.throws(()=>parseRoofGeoJson(JSON.stringify(p)));
 assert.throws(()=>parseRoofGeoJson(' '.repeat(100001)));
});

test('rejects self-crossing and zero-area outlines',()=>{
 for(const ring of [[[0,0],[0.01,0.01],[0,0.01],[0.01,0],[0,0]],[[0,0],[0.01,0],[0.02,0],[0,0]]]) assert.throws(()=>parseRoofGeoJson(JSON.stringify({type:'Polygon',coordinates:[ring]})));
});

test('geographic export closes the ring, preserves coordinates and marks unverified status',()=>{
 const points=parseRoofGeoJson(JSON.stringify(polygon));
 const text=roofGeoJsonExport(points), exported=JSON.parse(text);
 assert.deepEqual(parseRoofGeoJson(text),points);
 assert.deepEqual(exported.geometry.coordinates[0][0],exported.geometry.coordinates[0].at(-1));
 assert.equal(exported.properties.status,'preliminary-unverified');
 assert.throws(()=>roofGeoJsonExport([]));
});

test('centres narrow outlines on both axes so zoom targets the roof',()=>{
 assert.equal(geographicOutline([[0,0],[10,0],[10,1],[0,1]]),'20,163 280,163 280,137 20,137');
 assert.equal(geographicOutline([[0,0],[1,0],[1,10],[0,10]]),'137,280 163,280 163,20 137,20');
 assert.equal(geographicOutline([[0,0],[10,0],[10,10],[0,10]]),'20,280 280,280 280,20 20,20');
});

test('coordinate CSV preserves ordered numeric vertices and rejects invalid geometry',()=>{
 const points=parseRoofGeoJson(JSON.stringify(polygon));
 const rows=roofGeographicCsv(points).trim().split('\r\n');
 assert.equal(rows[0],'vertex,longitude_degrees,latitude_degrees,crs,status');
 assert.equal(rows.length,4);
 assert.equal(rows[1],'1,-0.4,51.8,EPSG:4326,preliminary-unverified');
 assert.equal(rows[3],'3,-0.399,51.801,EPSG:4326,preliminary-unverified');
 assert.throws(()=>roofGeographicCsv([[0,0],[1,1],[2,2]]));
});

test('GeoJSON size limit counts UTF-8 bytes for pasted Unicode properties',()=>{
 const small=JSON.stringify({type:'Feature',geometry:polygon,properties:{note:'é'.repeat(100)}});
 assert.equal(parseRoofGeoJson(small).length,3);
 const large=JSON.stringify({type:'Feature',geometry:polygon,properties:{note:'é'.repeat(60000)}});
 assert.ok(large.length<100000);
 assert.throws(()=>parseRoofGeoJson(large),/at most 100 KB/);
});

test('spherical distances include closing edge, latitude scaling and reversal invariance',()=>{
 const points: [number,number][]=[[0,0],[0.001,0],[0.001,0.001],[0,0.001]];
 const d=geographicDistances(points);
 assert.equal(d.edges.length,4);
 assert.deepEqual([d.edges[3].from,d.edges[3].to],[4,1]);
 assert.ok(Math.abs(d.edges[0].metres-111.1950802335)<1e-6);
 assert.ok(Math.abs(d.perimeterMetres-444.7803209)<0.001);
 assert.ok(Math.abs(geographicDistances([...points].reverse()).perimeterMetres-d.perimeterMetres)<1e-8);
 const north=geographicDistances(points.map(([x,y])=>[x,y+60]));
 assert.ok(Math.abs(north.edges[0].metres-55.5975401)<0.001);
 assert.throws(()=>geographicDistances([[0,0],[1,1],[2,2]]));
});

test('distance record contains geometry, method and reconciled unrounded distances',()=>{
 const points=parseRoofGeoJson(JSON.stringify(polygon));
 const record=JSON.parse(geographicDistanceRecord(points));
 assert.deepEqual(record.geometry,polygon);
 assert.equal(record.status,'preliminary-unverified');
 assert.equal(record.method.earthRadiusMetres,6371008.8);
 assert.equal(record.perimeterMetres,record.edges.reduce((sum:number,e:{metres:number})=>sum+e.metres,0));
 assert.equal(record.edges.at(-1).to,1);
 assert.equal(record.version,1);
 assert.throws(()=>geographicDistanceRecord([[0,0],[1,1],[2,2]]));
});

test('spherical footprint area matches analytic latitude rectangles and is orientation invariant',()=>{
 const radius=6371008.8, rad=Math.PI/180;
 for (const latitude of [0,51.8,-51.8,80]) {
  const ring:[number,number][]=[[-0.4,latitude],[-0.3999,latitude],[-0.3999,latitude+0.0001],[-0.4,latitude+0.0001]];
  const expected=radius**2*0.0001*rad*(Math.sin((latitude+0.0001)*rad)-Math.sin(latitude*rad));
  const actual=geographicArea(ring);
  assert.ok(Math.abs(actual-expected)<1e-6);
  assert.ok(Math.abs(geographicArea([...ring].reverse())-actual)<1e-6);
  assert.ok(Math.abs(geographicArea([...ring.slice(2),...ring.slice(0,2)])-actual)<1e-6);
 }
});
test('footprint area handles concavity and rejects invalid rings',()=>{
 const rectangle:[number,number][]=[[0,0],[0.002,0],[0.002,0.002],[0,0.002]];
 const notch:[number,number][]=[[0.001,0.001],[0.002,0.001],[0.002,0.002],[0.001,0.002]];
 const concave:[number,number][]=[[0,0],[0.002,0],[0.002,0.001],[0.001,0.001],[0.001,0.002],[0,0.002]];
 assert.ok(Math.abs(geographicArea(concave)-(geographicArea(rectangle)-geographicArea(notch)))<1e-6);
 assert.throws(()=>geographicArea([[0,0],[1,1],[0,1],[1,0]]));
 assert.throws(()=>geographicArea([[0,0],[2,0],[0,1]]));
});

test('measurement record keeps full precision area, distances and validated geometry together',()=>{
 const points=parseRoofGeoJson(JSON.stringify(polygon));
 const record=JSON.parse(geographicMeasurementRecord(points));
 assert.equal(record.format,'jr-geographic-measurements');
 assert.equal(record.version,1);
 assert.equal(record.status,'preliminary-unverified');
 assert.equal(record.crs,'EPSG:4326');
 assert.deepEqual(record.geometry,polygon);
 assert.equal(record.footprintAreaSquareMetres,geographicArea(points));
 assert.deepEqual(record.edges,geographicDistances(points).edges);
 assert.equal(record.perimeterMetres,geographicDistances(points).perimeterMetres);
 assert.deepEqual(record.units,{distance:'metres',area:'square-metres',bearing:'degrees-clockwise-from-true-north'});
 assert.deepEqual(record.bearings,geographicBearings(points));
 assert.equal(record.methods.bearing,'spherical-initial-true-north');
 assert.equal(record.methods.earthRadiusMetres,6371008.8);
 assert.match(record.limitations,/Not adopted into estimate quantities/);
 const edited:[number,number][]=points.map(p=>[...p]);edited[0][0]-=0.0001;
 assert.notEqual(JSON.parse(geographicMeasurementRecord(edited)).footprintAreaSquareMetres,record.footprintAreaSquareMetres);
 assert.throws(()=>geographicMeasurementRecord([[0,0],[1,1],[0,1],[1,0]]));
});

test('local projected preview corrects longitude scale and centres north-up geometry',()=>{
 for(const latitude of [0,51.8,-51.8,60,80]) {
  const points:[number,number][]=[[0,latitude],[0.001,latitude],[0.001,latitude+0.001],[0,latitude+0.001]];
  const screen=geographicProjectedOutline(points).split(' ').map(p=>p.split(',').map(Number));
  const width=screen[1][0]-screen[0][0],height=screen[0][1]-screen[3][1];
  assert.ok(Math.abs(width/height-Math.cos((latitude+0.0005)*Math.PI/180))<1e-10);
  assert.ok(Math.abs((screen[0][0]+screen[1][0])/2-150)<1e-10);
  assert.ok(Math.abs((screen[0][1]+screen[3][1])/2-150)<1e-10);
  assert.ok(screen[3][1]<screen[0][1]);
  assert.ok(screen.flat().every(v=>Number.isFinite(v)&&v>=19.999&&v<=280.001));
  const moved=geographicProjectedOutline(points.map(([x,y])=>[x+120,y])).split(' ').flatMap(p=>p.split(',').map(Number));
  screen.flat().forEach((v,i)=>assert.ok(Math.abs(v-moved[i])<1e-7));
 }
 assert.throws(()=>geographicProjectedOutline([[0,0],[1,1],[0,1],[1,0]]));
});

test('georeferenced image frame aligns source bounds with projected vertices',()=>{
 const points:[number,number][]=[[-0.4,51.8],[-0.399,51.8],[-0.399,51.801],[-0.4,51.801]];
 const b={west:-0.4,south:51.8,east:-0.399,north:51.801};
 const frame=geographicImageFrame(points,b);
 const screen=geographicProjectedOutline(points).split(' ').map(p=>p.split(',').map(Number));
 assert.ok(Math.abs(frame.x-screen[3][0])<1e-7);
 assert.ok(Math.abs(frame.y-screen[3][1])<1e-7);
 assert.ok(Math.abs(frame.x+frame.width-screen[1][0])<1e-7);
 assert.ok(Math.abs(frame.y+frame.height-screen[1][1])<1e-7);
 for(const bounds of [{...b,west:0},{...b,east:NaN},{...b,north:95},{...b,east:2},{...b,west:-0.3995}])assert.throws(()=>geographicImageFrame(points,bounds));
 const wider=geographicImageFrame(points,{west:-0.401,south:51.799,east:-0.398,north:51.802});
 assert.ok(wider.x<frame.x&&wider.y<frame.y&&wider.width>frame.width);
});

test('measurement CSV retains edge coordinates, numeric precision and preliminary context',()=>{
 const points:[number,number][]=[[-0.4,51.8],[-0.399,51.8],[-0.399,51.801],[-0.4,51.801]];
 const csv=geographicMeasurementCsv(points);
 const rows=csv.trimEnd().split('\r\n').map(row=>row.split(','));
 assert.equal(rows.length,9);
 assert.ok(rows.every(row=>row.length===17));
 const record=JSON.parse(geographicMeasurementRecord(points));
 record.edges.forEach((edge:any,i:number)=>{
  assert.deepEqual(rows[i+1].slice(0,7),['edge',String(edge.from),String(edge.to),...points[edge.from-1].map(String),...points[edge.to-1].map(String)]);
  assert.equal(Number(rows[i+1][7]),edge.metres);
  assert.equal(Number(rows[i+1][14]),record.bearings[i].degrees);
  assert.equal(rows[i+1][15],record.units.bearing);
  assert.equal(rows[i+1][16],record.methods.bearing);
 });
 assert.equal(Number(rows[5][7]),record.perimeterMetres);
 assert.equal(Number(rows[6][7]),record.footprintAreaSquareMetres);
 assert.equal(rows[6][8],'m2');
 for(const [index,direction,value] of [[7,'east_west',record.northAlignedFootprintExtents.eastWestMetres],[8,'north_south',record.northAlignedFootprintExtents.northSouthMetres]] as const){
  assert.equal(rows[index][0],'footprint_extent_'+direction);
  assert.deepEqual(rows[index].slice(1,7),['','','','','','']);
  assert.deepEqual(rows[index].slice(7,10),[String(value),'m',record.methods.footprintExtents]);
  assert.match(rows[index][13],/enclosing box dimension/);
  assert.deepEqual(rows[index].slice(14),['','','']);
 }
 assert.deepEqual(rows[0].slice(14),['initial_bearing_degrees_true','bearing_unit','bearing_method']);
 assert.deepEqual(rows[5].slice(14),['','','']);assert.deepEqual(rows[6].slice(14),['','','']);
 for(const row of rows.slice(1)){
  assert.equal(row[10],'EPSG:4326');assert.equal(row[11],'preliminary-unverified');
  assert.equal(row[12],'6371008.8');assert.match(row[13],/not adopted into estimates/);
 }
 const edited:[number,number][]=points.map(p=>[...p]);edited[0][0]-=0.0001;
 assert.notEqual(geographicMeasurementCsv(edited),csv);
 assert.throws(()=>geographicMeasurementCsv([[0,0],[1,1],[0,1],[1,0]]));
});

test('midpoint insertion splits selected and closing edges without mutating source',()=>{
 const points:[number,number][]=[[0,0],[0.002,0],[0.002,0.002],[0,0.002]];
 const before=JSON.stringify(points);
 assert.deepEqual(insertGeographicMidpoint(points,0),[[0,0],[0.001,0],[0.002,0],[0.002,0.002],[0,0.002]]);
 assert.deepEqual(insertGeographicMidpoint(points,3),[...points,[0,0.001]]);
 assert.equal(JSON.stringify(points),before);
 for(const index of [-1,4,0.5,NaN])assert.throws(()=>insertGeographicMidpoint(points,index));
 const full:[number,number][]=Array.from({length:500},(_,i)=>[Math.cos(i*2*Math.PI/500)*0.01,Math.sin(i*2*Math.PI/500)*0.01]);
 assert.throws(()=>insertGeographicMidpoint(full,0),/at most 500/);
});

test('review record import trusts only validated boundary geometry',()=>{
 const points=parseRoofGeoJson(JSON.stringify(polygon));
 const record=JSON.parse(geographicMeasurementRecord(points));
 assert.deepEqual(parseGeographicImport(JSON.stringify(record)),points);
 record.footprintAreaSquareMetres=999999;record.perimeterMetres=-1;record.edges=[];record.methods={distance:'invented'};
 assert.deepEqual(parseGeographicImport(JSON.stringify(record)),points);
 assert.deepEqual(parseGeographicImport(JSON.stringify(polygon)),points);
 for(const patch of [{version:2},{crs:'EPSG:3857'},{coordinateOrder:'latitude,longitude'},{status:'approved'},{geometry:{type:'Point',coordinates:[0,0]}}])assert.throws(()=>parseGeographicImport(JSON.stringify({...record,...patch})));
 assert.throws(()=>parseGeographicImport(' '.repeat(256001)),/256 KB/);
});

test('initial geographic bearings follow true north, edge direction and closure',()=>{
 const points:[number,number][]=[[0,0],[0.01,0],[0.01,0.01],[0,0.01]];
 const before=JSON.stringify(points),edges=geographicBearings(points);
 assert.deepEqual(edges.map(e=>[e.from,e.to]),[[1,2],[2,3],[3,4],[4,1]]);
 [90,0,270,180].forEach((value,i)=>assert.ok(Math.abs(edges[i].degrees-value)<0.001));
 const reversed=geographicBearings([...points].reverse());
 [90,180,270,0].forEach((value,i)=>assert.ok(Math.abs(reversed[i].degrees-value)<0.001));
 const west=geographicBearings([[0,0],[-0.01,0.01],[-0.01,0]])[0].degrees;
 assert.ok(west>314.99&&west<315.01);
 assert.equal(JSON.stringify(points),before);
 assert.throws(()=>geographicBearings([]));
 assert.throws(()=>geographicBearings([[0,0],[1,1],[0,1],[1,0]]));
});

test('maximum-size measurement export reopens while geometry and envelope limits remain bounded',()=>{
 const points:[number,number][]=Array.from({length:500},(_,i)=>[-0.4+0.001*Math.cos(i*2*Math.PI/500),51.8+0.001*Math.sin(i*2*Math.PI/500)]);
 const text=geographicMeasurementRecord(points);
 assert.ok(new TextEncoder().encode(text).byteLength>100000);
 assert.deepEqual(parseGeographicImport(text),points);
 const raw=JSON.stringify(polygon)+' '.repeat(100000);
 assert.throws(()=>parseGeographicImport(raw),/100 KB/);
 const record=JSON.parse(text);record.padding='x'.repeat(256000);
 assert.throws(()=>parseGeographicImport(JSON.stringify(record)),/256 KB/);
 record.padding='é'.repeat(100000);
 const multibyte=JSON.stringify(record);
 assert.ok(multibyte.length<256000);
 assert.ok(new TextEncoder().encode(multibyte).byteLength>256000);
 assert.throws(()=>parseGeographicImport(multibyte),/256 KB/);
 record.padding='';record.geometry.coordinates[0].splice(1,0,[-0.398999,51.800001]);
 assert.throws(()=>parseGeographicImport(JSON.stringify(record)),/3–500/);
});

test('standalone SVG retains validated geometry and explicit preliminary limitations',()=>{
 const points=parseRoofGeoJson(JSON.stringify(polygon)),svg=geographicOutlineSvg(points);
 assert.ok(svg.includes(`points="${geographicProjectedOutline(points)}"`));
 assert.equal((svg.match(/<circle /g)||[]).length,3);
 const metadata=JSON.parse(svg.match(/<metadata>(.*?)<\/metadata>/)![1]);
 assert.deepEqual(metadata.geometry,polygon);assert.equal(metadata.status,'preliminary-unverified');
 assert.ok(svg.includes(geographicArea(points).toFixed(2)));
 assert.match(svg,/Do not measure from drawing or use for construction/);
 assert.doesNotMatch(svg,/<script|<image|href=/);
 assert.throws(()=>geographicOutlineSvg([[0,0],[1,1],[0,1],[1,0]]));
});

test('SVG edge labels are opt-in and match all current edge distances including closure',()=>{
 const points=parseRoofGeoJson(JSON.stringify(polygon));
 assert.doesNotMatch(geographicOutlineSvg(points),/Preliminary edge length labels/);
 const svg=geographicOutlineSvg(points,{showEdgeLengths:true});
 for(const edge of geographicDistances(points).edges)assert.ok(svg.includes(`${edge.from}→${edge.to}: ~${edge.metres.toFixed(2)} m`));
 const wide=geographicOutlineSvg([[0,0],[0.01,0],[0.01,0.001],[0,0.001]],{showEdgeLengths:true});
 assert.match(wide,/text-anchor="start"/);assert.match(wide,/text-anchor="end"/);
 const plainMetadata=geographicOutlineSvg(points).match(/<metadata>(.*?)<\/metadata>/)![1];
 assert.equal(svg.match(/<metadata>(.*?)<\/metadata>/)![1],plainMetadata);
});

test('map positions invert the local projection without mutating the boundary',()=>{
 for(const points of [parseRoofGeoJson(JSON.stringify(polygon)),[[10,-35],[10.001,-35],[10.001,-34.999]] as [number,number][]]){
 const before=JSON.stringify(points);
 geographicProjectedOutline(points).split(' ').forEach((pair,i)=>{
 const [x,y]=pair.split(',').map(Number),actual=geographicCoordinateAt(points,x,y);
 assert.ok(Math.abs(actual[0]-points[i][0])<1e-12);assert.ok(Math.abs(actual[1]-points[i][1])<1e-12);
 });assert.equal(JSON.stringify(points),before);
 assert.throws(()=>geographicCoordinateAt(points,NaN,0));assert.throws(()=>geographicCoordinateAt(points,1e12,1e12));
 }
});

test('single-pitch area uses horizontal projection and rejects invalid inputs', async () => {
 const {geographicSinglePitchArea}=await import('../src/roof-geojson.ts');
 assert.equal(geographicSinglePitchArea(100,0),100);
 assert.ok(Math.abs(geographicSinglePitchArea(100,60)-200)<1e-9);
 for(const pitch of [-1,90,Infinity,NaN]) assert.throws(()=>geographicSinglePitchArea(100,pitch));
 for(const area of [0,-1,Infinity,NaN]) assert.throws(()=>geographicSinglePitchArea(area,30));
});

test('percentage grade matches equivalent angle and rejects invalid or overflowing values', async () => {
 const {geographicSingleGradeArea,geographicSinglePitchArea}=await import('../src/roof-geojson.ts');
 assert.equal(geographicSingleGradeArea(100,0),100);
 assert.ok(Math.abs(geographicSingleGradeArea(100,100)-geographicSinglePitchArea(100,45))<1e-9);
 assert.ok(Math.abs(geographicSingleGradeArea(100,200)-100*Math.sqrt(5))<1e-9);
 for(const grade of [-1,Infinity,NaN]) assert.throws(()=>geographicSingleGradeArea(100,grade));
 assert.throws(()=>geographicSingleGradeArea(Number.MAX_VALUE,100));
});

test('pitch preview review record reopens only its validated boundary', async () => {
 const {geographicPitchPreviewRecord,parseGeographicImport}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[-0.4,52],[-0.399,52],[-0.399,52.001],[-0.4,52.001]];
 const record=geographicPitchPreviewRecord(points,'percent',100);
 const reopen=(overrides:object)=>parseGeographicImport(JSON.stringify({...record,...overrides}));
 assert.deepEqual(reopen({assumedPitch:{unit:'degrees',value:999},grossSurfaceAreaM2:-1,approved:true}),points);
 for(const fields of [{version:2},{crs:'EPSG:3857'},{coordinateOrder:'latitude,longitude'},{status:'approved'},{boundary:null}]) assert.throws(()=>reopen(fields));
});

test('rise per 12 handles 6:12 as 50% grade and rejects negative rise', async () => {
 const {geographicAssumedPitchArea,geographicPitchPreviewRecord}=await import('../src/roof-geojson.ts');
 assert.equal(geographicAssumedPitchArea(100,'rise-per-12',6),geographicAssumedPitchArea(100,'percent',50));
 assert.throws(()=>geographicAssumedPitchArea(100,'rise-per-12',-1));
 const record=geographicPitchPreviewRecord([[0,0],[0.001,0],[0,0.001]],'rise-per-12',6);
 assert.deepEqual(record.assumedPitch,{unit:'rise-per-12',value:6});
 assert.equal(record.grossSurfaceAreaM2,record.horizontalAreaM2*Math.hypot(1,0.5));
});

test('pitch review records preserve optional roof-plane deductions without altering gross area', async () => {
 const {geographicPitchPreviewRecord}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[0,0],[0.001,0],[0,0.001]];
 const original=geographicPitchPreviewRecord(points,'degrees',45);
 assert.equal('netSurfaceAreaM2' in original,false);
 const record=geographicPitchPreviewRecord(points,'degrees',45,10);
 assert.equal(record.grossSurfaceAreaM2,original.grossSurfaceAreaM2);
 assert.equal(record.netSurfaceAreaM2,record.grossSurfaceAreaM2-10);
 for(const opening of [-1,Infinity,original.grossSurfaceAreaM2+1])assert.throws(()=>geographicPitchPreviewRecord(points,'degrees',45,opening));
});

test('local preview scale tracks ground distance for a latitude-dominated outline',async()=>{
 const {geographicPreviewMetresPerUnit}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[0,52],[0.001,52],[0.001,52.001],[0,52.001]];
 assert.ok(Math.abs(geographicPreviewMetresPerUnit(points)*260-111.19508)<0.0001);
});

test('non-adjacent geographic corners give a direct span, not the sum of edges',async()=>{
 const {geographicPointDistance,geographicDistances}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[0,0],[0.001,0],[0.001,0.001],[0,0.001]];
 const distance=geographicPointDistance(points[0],points[2]);
 assert.ok(Math.abs(distance-157.25359)<0.0001);
 assert.ok(distance<geographicDistances(points).edges.slice(0,2).reduce((sum,e)=>sum+e.metres,0));
});

test('point bearing follows travel from start to target and wraps at true north',async()=>{
 const {geographicPointBearing}=await import('../src/roof-geojson.ts');
 assert.equal(geographicPointBearing([0,0],[0,1]),0);
 assert.equal(geographicPointBearing([0,1],[0,0]),180);
 assert.equal(geographicPointBearing([0,0],[1,0]),90);
 assert.equal(geographicPointBearing([1,0],[0,0]),270);
});

test('span review preserves ordered endpoints and rejects invalid corner selections',async()=>{
 const {geographicSpanReviewRecord}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[0,0],[0.001,0],[0.001,0.001],[0,0.001]];
 const review=geographicSpanReviewRecord(points,2,0);
 assert.deepEqual(review.from,{corner:3,coordinate:points[2]});
 assert.deepEqual(review.to,{corner:1,coordinate:points[0]});
 assert.ok(Math.abs(review.horizontalDistanceMetres-157.25359)<0.0001);
 for(const bad of [2,4,-1,0.5])assert.throws(()=>geographicSpanReviewRecord(points,2,bad));
});

test('span review import accepts only the validated boundary',async()=>{
 const {geographicSpanReviewRecord,parseGeographicImport}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[0,0],[0.001,0],[0.001,0.001],[0,0.001]];
 const image={sha256:'b'.repeat(64),bounds:{west:-0.01,south:-0.01,east:0.01,north:0.01},url:'data:image/private'};
 const original=geographicSpanReviewRecord(points,0,2,image);
 assert.deepEqual(original.referenceImage,JSON.parse(geographicMeasurementRecord(points,image)).referenceImage);
 assert.ok(!JSON.stringify(original).includes(image.url));
 assert.throws(()=>geographicSpanReviewRecord(points,0,2,{...image,sha256:'bad'}),/fingerprint/);
 const read=(data:object)=>parseGeographicImport(JSON.stringify({...original,...data}));
 assert.deepEqual(read({from:null,to:null,horizontalDistanceMetres:1,initialBearingDegreesTrue:999,approved:true}),points);
 for(const invalid of [{version:2},{crs:'EPSG:3857'},{coordinateOrder:'latitude,longitude'},{status:'approved'},{boundary:null}])assert.throws(()=>read(invalid));
});

test('standalone span SVG includes an annotated diagonal only when requested',async()=>{
 const {geographicOutlineSvg}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[0,0],[0.001,0],[0.001,0.001],[0,0.001]];
 const plain=geographicOutlineSvg(points);
 assert.ok(!plain.includes('Preliminary measured span'));
 const svg=geographicOutlineSvg(points,{span:{fromIndex:0,toIndex:2}});
 assert.match(svg,/Preliminary span 1 → 3: ~157.25 m horizontal · 45.0° true/);
 assert.match(svg,/stroke-dasharray="5 3"/);
 assert.throws(()=>geographicOutlineSvg(points,{span:{fromIndex:0,toIndex:0}}));
});

test('footprint bounding dimensions distinguish east–west from north–south at UK latitude',async()=>{
 const {geographicFootprintExtents}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[0,52],[0.001,52],[0.001,52.001],[0,52.001]];
 const extents=geographicFootprintExtents(points);
 assert.ok(Math.abs(extents.northSouthMetres-111.19508)<0.0001);
 assert.ok(extents.eastWestMetres>68&&extents.eastWestMetres<69);
 assert.deepEqual(geographicFootprintExtents([...points].reverse()),extents);
 const record=JSON.parse(geographicMeasurementRecord(points));
 assert.deepEqual(record.northAlignedFootprintExtents,extents);
 assert.equal(record.methods.footprintExtents,'local-spherical-equirectangular-mid-latitude');
 record.northAlignedFootprintExtents.eastWestMetres=-999;
 assert.deepEqual(parseGeographicImport(JSON.stringify(record)),points);
});

test('outline SVG adds north-aligned bounds only when requested',async()=>{
 const {geographicOutlineSvg}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[0,0],[0.001,0],[0,0.002]];
 assert.ok(!geographicOutlineSvg(points).includes('North-aligned footprint bounds'));
 const annotated=geographicOutlineSvg(points,{showFootprintBounds:true});
 assert.match(annotated,/<rect aria-label="North-aligned footprint bounds"/);
 assert.match(annotated,/Approximate bounds: 111.20 m E–W × 222.39 m N–S/);
});

test('measurement review can identify the displayed local image without importing its claims',()=>{
 const points=parseRoofGeoJson(JSON.stringify(polygon));
 const image={sha256:'a'.repeat(64),bounds:{west:-0.5,south:51.7,east:-0.3,north:51.9},url:'data:image/private'};
 const raw=geographicMeasurementRecord(points,image);
 const {referenceImage}=JSON.parse(raw);
 assert.equal(referenceImage.sha256,image.sha256);
 assert.deepEqual(referenceImage.bounds,image.bounds);
 assert.equal(referenceImage.status,'preliminary-unverified');
 assert.ok(!raw.includes(image.url));
 const svg=geographicOutlineSvg(points,{image,showFootprintBounds:true});
 assert.deepEqual(JSON.parse(svg.match(/<metadata>(.*?)<\/metadata>/)![1]).referenceImage,referenceImage);
 assert.match(svg,/SHA-256 prefix: aaaaaaaaaaaa/);
 assert.ok(!svg.includes(image.url));
 assert.ok(!geographicOutlineSvg(points).includes('referenceImage'));

 assert.throws(()=>geographicMeasurementRecord(points,{...image,sha256:'bad'}),/fingerprint/);
 assert.throws(()=>geographicMeasurementRecord(points,{...image,bounds:{...image.bounds,east:-0.41}}),/contain/);
 referenceImage.bounds=null;
 assert.deepEqual(parseGeographicImport(JSON.stringify({...JSON.parse(raw),referenceImage})),points);
});

test('pitch review links displayed imagery without changing area or restoring source claims',async()=>{
 const {geographicPitchPreviewRecord}=await import('../src/roof-geojson.ts');
 const points:[number,number][]=[[0,0],[0.001,0],[0,0.001]];
 const image={sha256:'b'.repeat(64),bounds:{west:-0.01,south:-0.01,east:0.01,north:0.01}};
 const baseline=geographicPitchPreviewRecord(points,'degrees',30,10,5);
 const record=geographicPitchPreviewRecord(points,'degrees',30,10,5,image);
 assert.equal(record.areaIncludingWasteM2,baseline.areaIncludingWasteM2);
 assert.deepEqual(record.referenceImage,JSON.parse(geographicMeasurementRecord(points,image)).referenceImage);
 assert.deepEqual(parseGeographicImport(JSON.stringify({...record,referenceImage:{approved:true}})),points);
});

test('roof comparison preserves shared vertices and local scale',async()=>{
 const {geographicOutlineComparison}=await import('../src/roof-geojson.ts');
 const saved:[number,number][]=[[0,52],[0.001,52],[0,52.001]];
 const working:[number,number][]=[[-0.001,52],saved[1],saved[2]];
 const comparison=geographicOutlineComparison(saved,working)!;
 assert.notEqual(comparison.saved,comparison.working);
 assert.deepEqual(comparison.saved.split(' ').slice(1),comparison.working.split(' ').slice(1));
 assert.equal(geographicOutlineComparison(saved,saved)?.saved,geographicProjectedOutline(saved));
 assert.equal(geographicOutlineComparison(saved,saved.map(([x,y])=>[x+2,y])),null);
});

test('revision review records validated boundaries and unrounded signed changes',async()=>{
 const {geographicRevisionReviewRecord,geographicRevisionReviewSvg}=await import('../src/roof-geojson.ts');
 const saved:[number,number][]=[[0,52],[0.001,52],[0,52.001]];
 const working:[number,number][]=[[-0.001,52],saved[1],saved[2]];
 const review=geographicRevisionReviewRecord(saved,working);
 assert.equal(review.status,'preliminary-unverified');
 assert.deepEqual(review.saved.geometry,JSON.parse(roofGeoJsonExport(saved)).geometry);
 assert.deepEqual(review.working.geometry,JSON.parse(roofGeoJsonExport(working)).geometry);
 assert.equal(review.change.footprintAreaSquareMetres,geographicArea(working)-geographicArea(saved));
 assert.equal(review.change.perimeterMetres,geographicDistances(working).perimeterMetres-geographicDistances(saved).perimeterMetres);
 assert.equal(review.change.cornerCount,0);
 assert.deepEqual(parseGeographicImport(JSON.stringify(review)),working);
 assert.deepEqual(parseGeographicImport(JSON.stringify({...review,saved:null,change:{approved:true}})),working);
 for(const invalid of [{version:2},{status:'approved'},{crs:'EPSG:3857'},{working:null},{working:{geometry:{type:'Point',coordinates:[0,0]}}}]){
  assert.throws(()=>parseGeographicImport(JSON.stringify({...review,...invalid})));
 }

 assert.throws(()=>geographicRevisionReviewRecord(saved,[]));
 const svg=geographicRevisionReviewSvg(saved,working);
 assert.deepEqual(JSON.parse(svg.match(/<metadata>(.*?)<\/metadata>/)![1]),review);
 assert.match(svg,/Footprint change:/);
 assert.ok(!svg.includes('<image'));
 assert.throws(()=>geographicRevisionReviewSvg(saved,working.map(([x,y])=>[x+2,y])),/too far apart/);

});

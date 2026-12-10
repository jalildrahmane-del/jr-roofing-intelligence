import {roofWholePackCount} from './roof-pack-coverage.ts';
import {parseRoofPackPricePence} from './roof-pack-price.ts';
import {GeographicImagery,type GeographicImage} from './GeographicImagery.tsx';
import React, {useState, useRef, useMemo, useLayoutEffect} from 'react';
import {geographicSpanReviewRecord, geographicPointBearing, geographicPointDistance, geographicFootprintExtents, geographicWasteAdjustedArea, geographicPitchPreviewRecord, geographicAssumedPitchArea, type GeographicPitchUnit, geographicCoordinateLookup, geographicOutlineSvg, MAX_GEOGRAPHIC_IMPORT_BYTES, geographicBearings, geographicImageFrame, parseRoofGeoJson, parseGeographicImport, geographicProjectedOutline, geographicOutlineComparison, geographicRevisionReviewRecord, geographicRevisionReviewSvg, roofGeoJsonExport, roofGeographicCsv, geographicDistances, geographicDistanceRecord, geographicArea, geographicMeasurementRecord, geographicMeasurementCsv, insertGeographicMidpoint} from './roof-geojson.ts';
const formatBearing=(degrees:number)=>((Math.round(degrees*10)%3600)/10).toFixed(1);
export function RoofGeoJson({saved,onSave,savedReference,onSaveReference}:{savedReference?:string;onSaveReference?:(record:string|null,outline:string)=>Promise<void>;saved?:unknown;onSave?:(outline:string|null)=>Promise<void>}) {
 const [mapAction,setMapAction]=useState<'move'|'insert'>('move');
 const [movingCorner,setMovingCorner]=useState(false);
 const [showEdgeLengths,setShowEdgeLengths]=useState(false);
 const [touchPan,setTouchPan]=useState(false);
 const [showFootprintBounds,setShowFootprintBounds]=useState(false);
 const [imageVisible,setImageVisible]=useState(true),[imageOpacity,setImageOpacity]=useState(0.7);
 const [imagery,setImagery]=useState<GeographicImage|null>(null);
 const [selectedIndex,setSelectedIndex]=useState(0);
 const [coordinateDraftPending,setCoordinateDraftPending]=useState(false);
 const [openEditorRequest,setOpenEditorRequest]=useState(0);
 const [saving,setSaving]=useState(false);
 const [pasted,setPasted]=useState('');
 const [pitchRevision,setPitchRevision]=useState(0);
 const resetPitch=()=>setPitchRevision(revision=>revision+1);
 const [importing,setImporting]=useState(false);
 const request = useRef(0);
 const [future,setFuture]=useState<[number,number][][]>([]);
 const [history,setHistory]=useState<[number,number][][]>([]);
 const [zoom,setZoom]=useState(1),[centre,setCentre]=useState({x:150,y:150});
 const fitSegment=(start:number[]|undefined,end:number[]|undefined)=>{
  if(!start||!end)return;
  const [x,y]=start,[nx,ny]=end;
  setCentre({x:(x+nx)/2,y:(y+ny)/2});
  setZoom(Math.max(1,Math.min(8,300/(1.4*Math.max(Math.abs(nx-x),Math.abs(ny-y))))));
 };
 const fitView=()=>{setZoom(1);setCentre({x:150,y:150});};
 const resetView=()=>{setMovingCorner(false);setSelectedIndex(0);setOpenEditorRequest(0);fitView();};
 const savedPoints=useMemo(()=>{try{return saved?parseRoofGeoJson(JSON.stringify(saved)):null;}catch{return null;}},[saved]);
 const [points,setPoints]=useState<[number,number][]|null>(savedPoints),[error,setError]=useState('');
 const distances=useMemo(()=>points?geographicDistances(points):null,[points]);
 const bearings=useMemo(()=>points?geographicBearings(points):[],[points]);
 const outline=useMemo(()=>points?geographicProjectedOutline(points):'', [points]);
 const projectedCorners=useMemo(()=>outline?outline.split(' ').map(pair=>pair.split(',').map(Number)):[],[outline]);
 const projectedBounds=useMemo(()=>{
  if(!projectedCorners.length)return null;
  const xs=projectedCorners.map(p=>p[0]),ys=projectedCorners.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys);
  return {x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y};
 },[projectedCorners]);
 const edgeIndex=Math.min(selectedIndex,projectedCorners.length-1);
 const [spanTarget,setSpanTarget]=useState<number|null>(null);
 const [pickingSpan,setPickingSpan]=useState(false);
 useLayoutEffect(()=>{setSpanTarget(null);setPickingSpan(false);},[points]);
 const markerDisabled=(i:number)=>movingCorner||(pickingSpan
  ? i===edgeIndex||importing||saving
  : coordinateDraftPending&&i!==selectedIndex);
 const activateMarker=(i:number)=>{
  if(markerDisabled(i))return;
  if(pickingSpan){setSpanTarget(i);setPickingSpan(false);return;}
  setSelectedIndex(i);setOpenEditorRequest(n=>n+1);
 };
 const spanEnd=spanTarget!==null&&spanTarget!==edgeIndex?projectedCorners[spanTarget]:undefined;
 const spanDistance=points&&spanEnd&&spanTarget!==null?geographicPointDistance(points[edgeIndex],points[spanTarget]):null;
 const spanBearing=points&&spanEnd&&spanTarget!==null?geographicPointBearing(points[edgeIndex],points[spanTarget]):null;
 const edgeStart=projectedCorners[edgeIndex],edgeEnd=projectedCorners[(edgeIndex+1)%projectedCorners.length];
 const selectedDistance=distances?.edges[edgeIndex],selectedBearing=bearings[edgeIndex];
 const extents=useMemo(()=>points?geographicFootprintExtents(points):null,[points]);
 const metresPerUnit=extents?Math.max(extents.eastWestMetres,extents.northSouthMetres)/260:0;
 const maxScaleMetres=metresPerUnit*72/zoom;
 const scalePower=maxScaleMetres>0?10**Math.floor(Math.log10(maxScaleMetres)):0;
 const scaleMetres=scalePower*[5,2,1].find(n=>n*scalePower<=maxScaleMetres)!;
 const scaleLabel=scaleMetres>=1?`${Number(scaleMetres.toPrecision(2))} m`:`${Number((scaleMetres*100).toPrecision(2))} cm`;
 const area=useMemo(()=>points?geographicArea(points):null,[points]);
 const imageFrame=useMemo(()=>{try{return points&&imagery?geographicImageFrame(points,imagery.bounds):null;}catch{return null;}},[points,imagery]);
 const displayedImage=imageVisible&&imageFrame&&imagery?imagery:undefined;
 const hadImageFrame=useRef(false);
 useLayoutEffect(()=>{
  if(hadImageFrame.current&&!imageFrame){setZoom(1);setCentre({x:150,y:150});}
  hadImageFrame.current=Boolean(imageFrame);
 },[imageFrame]);
 const minZoom=imageFrame?Math.min(1,300/(1.1*Math.max(imageFrame.width,imageFrame.height))):1;
 const clampCentre=(x:number,y:number)=>({
 x:Math.max(Math.min(0,imageFrame?.x??0),Math.min(Math.max(300,imageFrame?imageFrame.x+imageFrame.width:300),x)),
 y:Math.max(Math.min(0,imageFrame?.y??0),Math.min(Math.max(300,imageFrame?imageFrame.y+imageFrame.height:300),y))});
 const pan=(x:number,y:number)=>setCentre(p=>clampCentre(p.x+x*30/zoom,p.y+y*30/zoom));
 const drag=useRef<{id:number;clientX:number;clientY:number;x:number;y:number;inverse:DOMMatrix}|null>(null);
 const coordinateLookup=useMemo(()=>points?geographicCoordinateLookup(points):null,[points]);
 const [pointerPlacement,setPointerPlacement]=useState<{x:number;y:number}|null>(null);
 const [touchPlacement,setTouchPlacement]=useState<{x:number;y:number}|null>(null);
 const placementPointerType=useRef('');
 useLayoutEffect(()=>{setPointerPlacement(null);placementPointerType.current='';},[movingCorner,points,centre,zoom]);
 useLayoutEffect(()=>setTouchPlacement(null),[movingCorner,points,selectedIndex,mapAction]);
 const placementPosition=pointerPlacement??touchPlacement??centre;
 let markerCoordinate;
 if(movingCorner&&coordinateLookup){
  try{markerCoordinate=coordinateLookup(placementPosition.x,placementPosition.y);}catch{/* The viewport can extend past valid WGS84 coordinates. */}
 }
 const placementStart=points?.[selectedIndex];
 const placementDistance=markerCoordinate&&placementStart?geographicPointDistance(placementStart,markerCoordinate):null;
 const placementAnchor=placementDistance!==null?projectedCorners[selectedIndex]:undefined;
 const placementEdges=points&&markerCoordinate&&placementStart?(()=>{
  const previousIndex=mapAction==='insert'?selectedIndex:(selectedIndex+points.length-1)%points.length;
  const nextIndex=(selectedIndex+1)%points.length;
  return {
   previousIndex,nextIndex,
   incoming:geographicPointDistance(points[previousIndex],markerCoordinate),
   outgoing:geographicPointDistance(markerCoordinate,points[nextIndex]),
  };
 })():null;

 const validateMapPlacement=(boundary:[number,number][],coordinate:[number,number])=>{
  const candidate=mapAction==='insert'?[...boundary.slice(0,selectedIndex+1),coordinate,...boundary.slice(selectedIndex+1)]:boundary.map((p,i)=>i===selectedIndex?coordinate:p);
  roofGeoJsonExport(candidate);
  return candidate;
 };
 let placementWarning='';
 let placementArea:number|null=null;
 let placementPerimeter:number|null=null;
 if(points&&markerCoordinate&&!coordinateDraftPending&&!importing&&!saving){
  try{
   const candidate=validateMapPlacement(points,markerCoordinate);
   placementArea=geographicArea(candidate);
   placementPerimeter=geographicDistances(candidate).perimeterMetres;
  }catch(err){placementWarning=(err as Error).message;}
 }

 const applyMapPosition=(x:number,y:number)=>{
 if(!movingCorner||!points||!coordinateLookup||coordinateDraftPending||importing||saving)return;
 try {
 const coordinate=coordinateLookup(x,y);
 const next=validateMapPlacement(points,coordinate);
 if(mapAction==='insert')setSelectedIndex(selectedIndex+1);
 request.current++;setFuture([]);setHistory(h=>[...h.slice(-19),points]);setPoints(next);setError('');setMovingCorner(false);fitView();setOpenEditorRequest(n=>n+1);
 }catch(err){setError((err as Error).message);}
 };
 const applyImport=(next:[number,number][])=>{
  if(JSON.stringify(next)===JSON.stringify(points))return;
  setHistory(h=>points?[...h.slice(-19),points]:[]);setFuture([]);setPoints(next);resetPitch();resetView();
 };
 const dirty=points!==null && JSON.stringify(points)!==JSON.stringify(savedPoints);
 const comparison=useMemo(()=>dirty&&savedPoints&&points?geographicOutlineComparison(savedPoints,points):null,[dirty,savedPoints,points]);
 const savedMeasurements=useMemo(()=>savedPoints?{
  area:geographicArea(savedPoints),
  perimeter:geographicDistances(savedPoints).perimeterMetres,
 }:null,[savedPoints]);

 return <details><summary>Preview georeferenced roof outline</summary>
 <p>Import one WGS84 roof boundary as a GeoJSON Polygon, single-part MultiPolygon or single-feature collection, or a downloaded geographic measurement, pitch, pack, span or revision comparison JSON record. A revision comparison restores only its working boundary. Only the horizontal boundary is imported; optional elevations are discarded. Lengths and horizontal area are recalculated; recorded pitch, pack inputs, span selections, totals and approval claims are ignored. Preliminary outline: save a roof revision to retain it. No imagery service or approved measurement.</p>
 <p aria-live="polite">{points ? dirty ? 'Unsaved geographic changes — save a roof revision to retain them.' : 'Geographic outline matches the saved roof revision.' : savedPoints ? 'Preview cleared; the saved geographic outline is unchanged.' : 'No geographic outline saved.'}</p>
 {dirty&&savedPoints&&savedMeasurements&&points&&area!==null&&distances&&<section aria-label="Compare with saved roof outline">
  <h4>Compare with saved roof outline</h4>
  {comparison?<><svg role="img" aria-label="Saved and working roof outlines at the same scale" viewBox="0 0 300 300" width="240" height="240" style={{maxWidth:'100%',height:'auto'}}>
   <polygon aria-label="Working outline" points={comparison.working} fill="#dcefe7" stroke="#246b54" strokeWidth="2"/>
   <polygon aria-label="Saved outline" points={comparison.saved} fill="none" stroke="#304b6b" strokeWidth="2" strokeDasharray="5 4"/>
  </svg><p>Dashed: saved outline. Solid: working outline.</p></>:<p>The outlines are too far apart to compare in one local map view.</p>}

  <p>Preliminary horizontal measurements. Saving a roof revision records the working outline.</p>
  <table><thead><tr><th scope="col">Measurement</th><th scope="col">Saved</th><th scope="col">Working</th><th scope="col">Change</th></tr></thead><tbody>
   {[
    {label:'Footprint (m²)',before:savedMeasurements.area,after:area,decimals:2},
    {label:'Perimeter (m)',before:savedMeasurements.perimeter,after:distances.perimeterMetres,decimals:2},
    {label:'Corners',before:savedPoints.length,after:points.length,decimals:0},
   ].map(({label,before,after,decimals})=><tr key={label}><th scope="row">{label}</th><td>{before.toFixed(decimals)}</td><td>{after.toFixed(decimals)}</td><td>{(after-before).toLocaleString('en-GB',{signDisplay:'exceptZero',minimumFractionDigits:decimals,maximumFractionDigits:decimals})}</td></tr>)}
  </tbody></table>
  <button type="button" disabled={importing||saving} onClick={()=>downloadPreviewJson('preliminary-roof-revision-comparison.json',geographicRevisionReviewRecord(savedPoints,points))}>Download roof revision comparison JSON</button>
  <button type="button" disabled={importing||saving||!comparison} onClick={()=>{
   const url=URL.createObjectURL(new Blob([geographicRevisionReviewSvg(savedPoints,points)],{type:'image/svg+xml'}));
   const link=document.createElement('a');link.href=url;link.download='preliminary-roof-revision-comparison.svg';
   document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }}>Download roof revision comparison SVG</button>

 </section>}
 {savedPoints && (dirty || !points) && <button type="button" disabled={saving} onClick={()=>{request.current++;setImporting(false);setPoints(savedPoints);resetPitch();setHistory([]);setFuture([]);setError('');resetView();}}>Restore saved geographic outline</button>}
 <details><summary>Paste GeoJSON boundary</summary>
 <label>GeoJSON boundary text<textarea value={pasted} onChange={e=>setPasted(e.target.value)} /></label>
 <p>Paste one WGS84 polygon (up to 100 KB) or measurement record (up to 256 KB). Import validates it before replacing the working outline. Undo geographic edit restores the previous boundary after a replacement import.</p>
 <button type="button" disabled={saving || !pasted.trim()} onClick={()=>{
 request.current++;setImporting(false);setError('');
 try {const next=parseGeographicImport(pasted);applyImport(next);setPasted('');}catch(e){setError((e as Error).message);}
 }}>Import pasted geographic outline</button></details>
 <label>Roof GeoJSON file<input type="file" accept=".geojson,.json,application/geo+json,application/json" onChange={async e=>{
 const file=e.target.files?.[0];e.target.value="";if(!file)return;
 const generation=++request.current;setImporting(true);setError('');
 try {if(file.size>MAX_GEOGRAPHIC_IMPORT_BYTES)throw Error('Geographic import must be at most 256 KB.');const text=await file.text();if(generation!==request.current)return;const parsed=parseGeographicImport(text);applyImport(parsed);}catch(err){if(generation===request.current)setError((err as Error).message);}finally{if(generation===request.current)setImporting(false);}
 }}/></label>
 {importing && <><p aria-live="polite">Reading geographic outline… Saving and boundary downloads are unavailable until validation finishes.</p><button type="button" onClick={()=>{request.current++;setImporting(false);}}>Cancel geographic import</button></>}
 {onSave && <button type="button" disabled={saving || importing || !points} onClick={async()=>{if(!points)return;setSaving(true);setError('');try{await onSave(roofGeoJsonExport(points));}catch(e){setError((e as Error).message);}finally{setSaving(false);}}}>{saving?'Saving geographic outline…':'Save geographic roof revision'}</button>}
 {onSave && saved != null && <button type="button" disabled={saving} onClick={async()=>{setSaving(true);setError('');try{await onSave(null);}catch(e){setError((e as Error).message);}finally{setSaving(false);}}}>Remove saved geographic outline</button>}
 {error&&<p role="alert">{error}</p>}
 {area!==null&&<section aria-label="Preliminary geographic footprint area"><h4>Preliminary footprint area</h4><p>Approximate horizontal footprint: <strong>{area.toFixed(2)}</strong> m²</p>{extents&&<p>Approximate north-aligned footprint extents: {extents.eastWestMetres.toFixed(2)} m east–west × {extents.northSouthMetres.toFixed(2)} m north–south. These are bounding dimensions, not individual roof edges.</p>}<p>Spherical approximation from the current boundary, not sloped roof area. Excludes pitch, openings and waste. Independently verify before estimating or construction; not adopted into quantities.</p>{points&&<SinglePitchPreview key={pitchRevision} horizontalArea={area} points={points} importing={importing} image={displayedImage}/>}</section>}
 {distances&&<section aria-label="Preliminary geographic distances"><h4>Preliminary horizontal distances</h4><p>Spherical estimate from imported coordinates; excludes roof slope and elevation. Independently verify before estimating or construction.</p><p>Approximate perimeter: {distances.perimeterMetres.toFixed(2)} m</p><table><thead><tr><th>Edge</th><th>Approximate length (m)</th><th>Initial bearing (° true)</th></tr></thead><tbody>{distances.edges.map((edge,i)=><tr key={edge.from}><td><button type="button" aria-label={`Select roof edge ${edge.from} to ${edge.to}`} aria-pressed={i===edgeIndex} disabled={movingCorner||(coordinateDraftPending&&i!==edgeIndex)} onClick={()=>setSelectedIndex(i)}>{edge.from} → {edge.to}</button></td><td>{edge.metres.toFixed(2)}</td><td>{formatBearing(bearings[i].degrees)}</td></tr>)}</tbody></table><p>Initial spherical bearings run clockwise from true north (0°), following the numbered edge direction, including the closing edge. Not magnetic compass headings or verified survey directions.</p></section>}
 {points&&<button type="button" disabled={importing} onClick={()=>{
 const url=URL.createObjectURL(new Blob([geographicOutlineSvg(points,{showEdgeLengths,showFootprintBounds,image:displayedImage})],{type:'image/svg+xml'}));
 const link=document.createElement('a');link.href=url;link.download='preliminary-geographic-outline.svg';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>Download geographic outline SVG</button>}
 {points&&<button type="button" disabled={importing} onClick={()=>{
 const url=URL.createObjectURL(new Blob([geographicDistanceRecord(points)],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download='preliminary-geographic-distances.json';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>Download geographic distance record</button>}
 {points&&<button type="button" disabled={importing} onClick={()=>{
 const url=URL.createObjectURL(new Blob([geographicMeasurementRecord(points,displayedImage)],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download='preliminary-geographic-measurements.json';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>Download geographic measurement record</button>}
 {points&&imageVisible&&imageFrame&&<p>The measurement JSON, outline SVG, span and pitch review downloads include the displayed image fingerprint and bounds. It does not include image pixels.</p>}
 {points&&<button type="button" disabled={importing} onClick={()=>{
 const url=URL.createObjectURL(new Blob([geographicMeasurementCsv(points)],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download='preliminary-geographic-measurements.csv';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>Download geographic measurements CSV</button>}
 {points&&<GeographicImagery points={points} onChange={setImagery} savedReference={savedReference} onSaveRecord={onSaveReference&&!importing?record=>onSaveReference(record,roofGeoJsonExport(points)):undefined}/>}
 {points&&imagery&&imageFrame&&<fieldset><legend>Reference image comparison</legend>
 <button type="button" onClick={()=>{setImageVisible(true);setZoom(minZoom);setCentre({x:imageFrame.x+imageFrame.width/2,y:imageFrame.y+imageFrame.height/2});}}>Fit reference image</button>
 <label><input type="checkbox" checked={imageVisible} onChange={e=>setImageVisible(e.target.checked)}/>Show reference image</label>
 <label>Reference image opacity<input type="range" min="0.1" max="1" step="0.05" value={imageOpacity} disabled={!imageVisible} onChange={e=>setImageOpacity(Number(e.target.value))}/></label>
 <span>{Math.round(imageOpacity*100)}% opacity</span>
 <p>Comparison controls only affect this preview; image bounds, source record and roof coordinates are unchanged.</p>
 </fieldset>}
 {points&&imagery&&!imageFrame&&<p role="alert">Reference image hidden: its bounds no longer contain the roof. Update the image bounds or remove it.</p>}
 {points&&<><GeoEditor projectedCorners={projectedCorners} removalBlocked={importing||saving} onPendingChange={setCoordinateDraftPending} edges={distances?.edges??[]} points={points} index={Math.min(selectedIndex,points.length-1)} setIndex={setSelectedIndex} openRequest={openEditorRequest} onApply={(next,focusIndex)=>{if(JSON.stringify(next)===JSON.stringify(points))return;setMovingCorner(false);request.current++;setImporting(false);setFuture([]);setHistory(h=>[...h.slice(-19),points]);setPoints(next);if(focusIndex===undefined){resetView();}else{fitView();setSelectedIndex(focusIndex);setOpenEditorRequest(n=>n+1);}}} /><button type="button" disabled={!history.length} onClick={()=>{
 const previous=history.at(-1);if(!previous)return;request.current++;setImporting(false);setFuture(f=>[...f.slice(-19),points]);setPoints(previous);resetPitch();setHistory(h=>h.slice(0,-1));setError('');resetView();
 }}>Undo geographic edit</button><button type="button" disabled={!future.length} onClick={()=>{
 const next=future.at(-1);if(!next)return;request.current++;setImporting(false);setHistory(h=>[...h.slice(-19),points]);setPoints(next);resetPitch();setFuture(f=>f.slice(0,-1));setError('');resetView();
 }}>Redo geographic edit</button><div role="group" aria-label="Geographic outline navigation">
 <button type="button" aria-pressed={movingCorner} disabled={!movingCorner&&(coordinateDraftPending||importing||saving)} onClick={()=>{setPickingSpan(false);setMapAction('move');setMovingCorner(v=>!v);setError('');}}>{movingCorner?'Cancel map edit':'Move selected corner on map'}</button>
 <button type="button" disabled={movingCorner||coordinateDraftPending||importing||saving||points.length>=500} onClick={()=>{setPickingSpan(false);setMapAction('insert');setMovingCorner(true);setError('');}}>Insert corner on map after selected</button>
 {movingCorner&&<p role="status">{mapAction==='insert'?`Click to insert a corner after corner ${selectedIndex+1}.`:`Click the new position for corner ${selectedIndex+1}.`} On touch screens, tap a position to preview it, then confirm. The full boundary will be validated; undo restores the previous outline. For keyboard placement, focus the map, pan the centre marker to the target and press Enter. Hold Shift with an arrow key for smaller steps. Press Escape to cancel.</p>}
 <button type="button" disabled={zoom>=8} onClick={()=>setZoom(z=>Math.min(8,z*2))}>Zoom in outline</button>
 <button type="button" disabled={zoom<=minZoom} onClick={()=>setZoom(z=>Math.max(minZoom,z/2))}>Zoom out outline</button>
 <button type="button" onClick={()=>pan(-1,0)}>Pan outline west</button>
 <button type="button" onClick={()=>pan(1,0)}>Pan outline east</button>
 <button type="button" onClick={()=>pan(0,-1)}>Pan outline north</button>
 <button type="button" onClick={()=>pan(0,1)}>Pan outline south</button>
 <button type="button" onClick={()=>{
 const [x,y]=outline.split(' ')[Math.min(selectedIndex,points.length-1)].split(',').map(Number);
 setCentre({x,y});setZoom(z=>Math.max(4,z));
 }}>Focus selected corner</button>
 <button type="button" onClick={()=>fitSegment(edgeStart,edgeEnd)}>Fit selected edge</button>
 <p aria-live="polite">{selectedDistance&&selectedBearing&&<>Selected edge: {selectedDistance.from} → {selectedDistance.to}. Approximate horizontal length: {selectedDistance.metres.toFixed(2)} m. Initial bearing: {formatBearing(selectedBearing.degrees)}° true.</>}</p>
 <button type="button" onClick={fitView}>Fit outline</button>
 <button type="button" aria-pressed={pickingSpan} disabled={!pickingSpan&&(movingCorner||importing||saving)} onClick={()=>setPickingSpan(value=>!value)}>{pickingSpan?'Cancel span target selection':'Pick span target on map'}</button>
 {pickingSpan&&<p role="status">Select a different map corner to measure from corner {edgeIndex+1}. Press Escape on the map to cancel.</p>}
 <label>Measure span to corner <select value={spanTarget===edgeIndex?'':spanTarget??''} onChange={e=>{setPickingSpan(false);setSpanTarget(e.target.value===''?null:Number(e.target.value));}}>
  <option value="">No span</option>
  {points.map((_,i)=>i===edgeIndex?null:<option key={i} value={i}>Corner {i+1}</option>)}
 </select></label>
 {spanDistance!==null&&<p aria-live="polite">Approximate straight-line span: <strong>{spanDistance.toFixed(2)} m</strong> horizontal.{spanBearing!==null&&<> Span direction from corner {edgeIndex+1} to {spanTarget!+1}: {formatBearing(spanBearing)}° true.</>}</p>}
 <button type="button" disabled={!spanEnd} onClick={()=>fitSegment(edgeStart,spanEnd)}>Fit measured span</button>
 <button type="button" disabled={!spanEnd||coordinateDraftPending||movingCorner||pickingSpan||importing||saving} onClick={()=>{
  if(!spanEnd||spanTarget===null||coordinateDraftPending||movingCorner||pickingSpan||importing||saving)return;
  setSelectedIndex(spanTarget);setSpanTarget(edgeIndex);
 }}>Reverse measured span</button>
 <button type="button" disabled={importing||!spanEnd} onClick={()=>{
  if(importing||!spanEnd||spanTarget===null)return;
  downloadPreviewJson('preliminary-roof-span-review.json',geographicSpanReviewRecord(points,edgeIndex,spanTarget,displayedImage));
 }}>Download preliminary span review JSON</button>
 <button type="button" disabled={importing||!spanEnd} onClick={()=>{
  if(importing||!spanEnd||spanTarget===null)return;
  const svg=geographicOutlineSvg(points,{image:displayedImage,span:{fromIndex:edgeIndex,toIndex:spanTarget}});
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  const link=document.createElement('a');link.href=url;link.download='preliminary-roof-span.svg';
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>Download preliminary span SVG</button>
 <label><input type="checkbox" checked={showFootprintBounds} onChange={e=>setShowFootprintBounds(e.target.checked)}/>Show north-aligned footprint bounds</label>
 <label><input type="checkbox" checked={showEdgeLengths} onChange={e=>setShowEdgeLengths(e.target.checked)}/>Show preliminary edge lengths</label>
 <label><input type="checkbox" checked={touchPan} disabled={movingCorner||pickingSpan} onChange={e=>setTouchPan(e.target.checked)}/>Drag map with touch</label>
 <span aria-live="polite">Outline zoom: {Number(zoom.toPrecision(3))}×</span></div><p id="geographic-map-keys">Drag the map with a mouse, or enable touch dragging to pan with a finger. Leave touch dragging off to scroll the page over the map. With the map focused, use arrow keys to pan, + or − to zoom, and Home to fit the outline.</p><svg tabIndex={0} aria-describedby="geographic-map-keys" onPointerDown={e=>{
 if(e.isPrimary)placementPointerType.current=e.pointerType;
 if(movingCorner||pickingSpan||(e.pointerType==='touch'&&!touchPan)||!e.isPrimary||e.button!==0||(e.target as Element).closest('[role="button"]'))return;
 const svg=e.currentTarget,matrix=svg.getScreenCTM();if(!matrix)return;
 drag.current={id:e.pointerId,clientX:e.clientX,clientY:e.clientY,...centre,inverse:matrix.inverse()};
 svg.setPointerCapture(e.pointerId);
 }} onPointerCancel={()=>{placementPointerType.current='';}} onPointerLeave={()=>setPointerPlacement(null)} onPointerMove={e=>{
 if(movingCorner&&e.pointerType==='mouse'){
  const matrix=e.currentTarget.getScreenCTM();
  if(matrix){
   const position=new DOMPoint(Math.floor(e.clientX),Math.floor(e.clientY)).matrixTransform(matrix.inverse());
   if(Number.isFinite(position.x)&&Number.isFinite(position.y))setPointerPlacement({x:position.x,y:position.y});
  }
  return;
 }
 const start=drag.current;if(!start||start.id!==e.pointerId)return;
 const dx=e.clientX-start.clientX,dy=e.clientY-start.clientY;
 setCentre(clampCentre(start.x-start.inverse.a*dx-start.inverse.c*dy,start.y-start.inverse.b*dx-start.inverse.d*dy));
 }} onLostPointerCapture={()=>{drag.current=null;}} onKeyDown={e=>{
 if(e.key==='Escape'&&(movingCorner||pickingSpan)){
  e.preventDefault();setPickingSpan(false);if(movingCorner){setMovingCorner(false);setError('');}return;
 }
 if(e.target!==e.currentTarget||e.altKey||e.ctrlKey||e.metaKey)return;
 const step=e.shiftKey?0.1:1;
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','+','=','-','Enter'].includes(e.key)){setPointerPlacement(null);setTouchPlacement(null);}
 switch(e.key){
  case 'ArrowLeft':pan(-step,0);break;
  case 'ArrowRight':pan(step,0);break;
  case 'ArrowUp':pan(0,-step);break;
  case 'ArrowDown':pan(0,step);break;
  case '+':case '=':setZoom(z=>Math.min(8,z*2));break;
  case '-':setZoom(z=>Math.max(minZoom,z/2));break;
  case 'Home':fitView();break;
  case 'Enter':if(!movingCorner)return;applyMapPosition(centre.x,centre.y);break;
  default:return;
 }
 e.preventDefault();
 }} onClick={e=>{
 const isTouch=(e.nativeEvent as PointerEvent).pointerType==='touch'||placementPointerType.current==='touch';
 placementPointerType.current='';
 if(!movingCorner||!points||coordinateDraftPending||importing||saving)return;
 try {
 const svg=e.currentTarget,matrix=svg.getScreenCTM();if(!matrix)throw Error('Map position is unavailable.');
 const cursor=svg.createSVGPoint();cursor.x=e.clientX;cursor.y=e.clientY;const location=cursor.matrixTransform(matrix.inverse());
 if(isTouch){setPointerPlacement(null);setTouchPlacement({x:location.x,y:location.y});}
 else applyMapPosition(location.x,location.y);
 }catch(err){setError((err as Error).message);}
 }} style={{cursor:movingCorner?'crosshair':pickingSpan?undefined:'grab',touchAction:touchPan&&!movingCorner&&!pickingSpan?'none':'auto'}} role="group" aria-label="Imported roof outline in longitude and latitude" viewBox={`${centre.x-150/zoom} ${centre.y-150/zoom} ${300/zoom} ${300/zoom}`}><title>North-up local projected outline</title>{imagery&&imageFrame&&imageVisible&&<image aria-label="Local reference imagery" href={imagery.url} opacity={imageOpacity} {...imageFrame} preserveAspectRatio="none" pointerEvents="none"/>}<polygon points={outline} fill={imagery&&imageFrame&&imageVisible?"#d6e6f233":"#d6e6f2"} stroke="#304b6b" strokeWidth={2/zoom} />{showFootprintBounds&&projectedBounds&&<rect {...projectedBounds} aria-label="North-aligned footprint bounds" fill="none" stroke="#6546a0" strokeWidth={2/zoom} strokeDasharray={`${6/zoom} ${4/zoom}`} pointerEvents="none"/>}{edgeStart&&edgeEnd&&<line aria-label={`Selected edge ${edgeIndex+1} to ${(edgeIndex+1)%projectedCorners.length+1}`} x1={edgeStart[0]} y1={edgeStart[1]} x2={edgeEnd[0]} y2={edgeEnd[1]} stroke="#b04410" strokeWidth={4/zoom} pointerEvents="none"/>}{edgeStart&&spanEnd&&<line aria-label="Preliminary corner span" x1={edgeStart[0]} y1={edgeStart[1]} x2={spanEnd[0]} y2={spanEnd[1]} stroke="#1c6651" strokeWidth={3/zoom} strokeDasharray={`${6/zoom} ${4/zoom}`} pointerEvents="none"/>}{showEdgeLengths&&distances&&<g aria-label="Preliminary edge length labels" pointerEvents="none">{outline.split(' ').map((coordinate,i,vertices)=>{const [x,y]=coordinate.split(',').map(Number);const [nx,ny]=vertices[(i+1)%vertices.length].split(',').map(Number);const edge=distances.edges[i];return <text key={i} x={(x+nx)/2} y={(y+ny)/2-8/zoom} textAnchor="middle" fontSize={11/zoom} fill="#172c42" stroke="white" strokeWidth={3/zoom} paintOrder="stroke">{edge.from}→{edge.to}: ~{edge.metres.toFixed(2)} m</text>;})}</g>}{outline.split(' ').map((coordinate,i)=>{const [x,y]=coordinate.split(',').map(Number);return <g key={i} role="button" tabIndex={0} aria-label={pickingSpan?`Use geographic vertex ${i+1} as span target`:`Select geographic vertex ${i+1}`} aria-pressed={pickingSpan?i===spanTarget:i===selectedIndex} aria-disabled={markerDisabled(i)} onClick={()=>activateMarker(i)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activateMarker(i);}}} style={{cursor:'pointer'}}><circle cx={x} cy={y} r={3/zoom} fill={i===selectedIndex?'#b04410':'#304b6b'} /><text x={x+5/zoom} y={y-5/zoom} fontSize={12/zoom} fill="#172c42" stroke="white" strokeWidth={2/zoom} paintOrder="stroke">{i+1}</text><circle cx={x} cy={y} r={12/zoom} fill="transparent" stroke={i===selectedIndex?'#b04410':'transparent'} strokeWidth={1/zoom}/></g>;})}{scaleMetres>0&&<g aria-label={`Approximate map scale: ${scaleLabel}`} transform={`translate(${centre.x-132/zoom},${centre.y+132/zoom})`} pointerEvents="none">
 <line x2={scaleMetres/metresPerUnit} stroke="white" strokeWidth={5/zoom}/>
 <line x2={scaleMetres/metresPerUnit} stroke="#172c42" strokeWidth={2/zoom}/>
 <text y={-5/zoom} fontSize={10/zoom} fill="#172c42" stroke="white" strokeWidth={2/zoom} paintOrder="stroke">~{scaleLabel}</text>
 </g>}<g aria-label="True north indicator" transform={`translate(${centre.x+125/zoom},${centre.y-120/zoom}) scale(${1/zoom})`} pointerEvents="none">
 <text y="0" textAnchor="middle" fontSize="11" fill="#172c42" stroke="white" strokeWidth="2" paintOrder="stroke">N</text>
 <path d="M0 5 L-5 15 L0 13 L5 15 Z" fill="#172c42" stroke="white" strokeWidth="1"/>
 </g>{placementAnchor&&<line aria-label="Placement distance guide" x1={placementAnchor[0]} y1={placementAnchor[1]} x2={placementPosition.x} y2={placementPosition.y} stroke="#172c42" strokeWidth={1.5/zoom} strokeDasharray={`${4/zoom} ${3/zoom}`} pointerEvents="none"/>}{placementEdges&&<polyline aria-label="Candidate roof edges" points={`${projectedCorners[placementEdges.previousIndex].join(',')} ${placementPosition.x},${placementPosition.y} ${projectedCorners[placementEdges.nextIndex].join(',')}`} fill="none" stroke="#246b54" strokeWidth={2/zoom} strokeDasharray={`${4/zoom} ${3/zoom}`} pointerEvents="none"/>}{movingCorner&&<g aria-label={pointerPlacement?'Pointer placement marker':touchPlacement?'Touch placement marker':'Keyboard placement centre'} transform={`translate(${placementPosition.x},${placementPosition.y}) scale(${1/zoom})`} pointerEvents="none" fill="none">
 <path d="M-8 0 H8 M0 -8 V8" stroke="white" strokeWidth="4"/>
 <path d="M-8 0 H8 M0 -8 V8" stroke="#172c42" strokeWidth="2"/>
 </g>}</svg>
 {movingCorner&&<p aria-live={pointerPlacement?"off":"polite"}>{markerCoordinate?`Placement longitude, latitude: ${markerCoordinate.map(value=>value.toFixed(7)).join(', ')}`:'Placement marker is outside WGS84 bounds.'}</p>}
 {placementDistance!==null&&<p>Approximate horizontal distance from corner {selectedIndex+1} to placement marker: <strong>{placementDistance.toFixed(2)} m</strong>.</p>}
 {placementEdges&&<p>Approximate candidate edges: corner {placementEdges.previousIndex+1} to marker <strong>{placementEdges.incoming.toFixed(2)} m</strong>; marker to corner {placementEdges.nextIndex+1} <strong>{placementEdges.outgoing.toFixed(2)} m</strong>. Preview only.</p>}

 {placementWarning&&<p aria-live={pointerPlacement?"off":"polite"}>Cannot place at the marker: {placementWarning}</p>}
 {placementArea!==null&&area!==null&&<p>Approximate footprint after placement: <strong>{placementArea.toFixed(2)}</strong> m² ({(placementArea-area).toLocaleString('en-GB',{signDisplay:'exceptZero',minimumFractionDigits:2,maximumFractionDigits:2})} m² change). Current outline stays unchanged until placement.</p>}

 {placementPerimeter!==null&&distances&&<p>Approximate perimeter after placement: <strong>{placementPerimeter.toFixed(2)}</strong> m ({(placementPerimeter-distances.perimeterMetres).toLocaleString('en-GB',{signDisplay:'exceptZero',minimumFractionDigits:2,maximumFractionDigits:2})} m change).</p>}
 {movingCorner&&touchPlacement&&!pointerPlacement&&<div role="group" aria-label="Touch placement review"><button type="button" disabled={!markerCoordinate||Boolean(placementWarning)||coordinateDraftPending||importing||saving} onClick={()=>applyMapPosition(touchPlacement.x,touchPlacement.y)}>Confirm touch placement</button><button type="button" onClick={()=>{setCentre(touchPlacement);setZoom(z=>Math.max(4,z));}}>Zoom to touch preview</button><button type="button" onClick={()=>setTouchPlacement(null)}>Discard touch preview</button></div>}
 <p>Select a numbered corner to edit its coordinates. Keyboard: focus a corner and press Enter or Space.</p><p>North is up. Local spherical equirectangular preview, corrected for longitude scale at the boundary’s mid-latitude. Approximate shape only; not a verified aerial survey. Do not measure from this preview.</p><p role="status">{points.length} geographic boundary points loaded. Longitude, latitude in degrees; not metres.</p><ol>{points.map((p,i)=><li key={i}>{p[0]}, {p[1]}</li>)}</ol><button type="button" disabled={importing} onClick={()=>{
 const url=URL.createObjectURL(new Blob([roofGeoJsonExport(points)],{type:'application/geo+json'}));
 const link=document.createElement('a');link.href=url;link.download='preliminary-roof-outline.geojson';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>Download validated GeoJSON outline</button><button type="button" disabled={importing} onClick={()=>{
 const url=URL.createObjectURL(new Blob([roofGeographicCsv(points)],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download='preliminary-geographic-vertices.csv';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }}>Download geographic coordinates CSV</button><button type="button" onClick={()=>{request.current++;setImporting(false);setPoints(null);setHistory([]);setFuture([]);setError('');}}>Clear geographic preview</button></>}
 </details>;
}

function GeoEditor({projectedCorners,removalBlocked,onPendingChange,edges,points,index,setIndex,openRequest,onApply}:{projectedCorners:number[][];removalBlocked:boolean;onPendingChange:(pending:boolean)=>void;edges:ReturnType<typeof geographicDistances>['edges'];points:[number,number][];index:number;setIndex:(index:number)=>void;openRequest:number;onApply:(points:[number,number][],focusIndex?:number)=>void}) {
 const [longitude,setLongitude]=useState(String(points[index][0])),[latitude,setLatitude]=useState(String(points[index][1])),[error,setError]=useState('');
 const [removal,setRemoval]=useState<{boundary:typeof points;index:number;next:typeof points;area:number;perimeter:number}|null>(null);
 const candidate=removal?.boundary===points&&removal.index===index?removal:null;
 const pending=longitude!==String(points[index][0])||latitude!==String(points[index][1]);
 useLayoutEffect(()=>{onPendingChange(pending);},[pending,onPendingChange]);
 const editor=useRef<HTMLDetailsElement>(null);
 useLayoutEffect(()=>{setLongitude(String(points[index][0]));setLatitude(String(points[index][1]));setRemoval(null);setError('');},[points,index]);
 useLayoutEffect(()=>{if(editor.current)editor.current.open=false;},[points]);
 useLayoutEffect(()=>{if(openRequest>0&&editor.current)editor.current.open=true;},[openRequest]);
 return <details ref={editor}><summary>Edit geographic vertex</summary>
 <p>Changes are preliminary and only applied after validation. Download the outline to keep them; save a geographic roof revision to retain them in the survey history.</p>
 <label>Geographic vertex<select aria-label="Geographic vertex" disabled={pending} value={index} onChange={e=>{const i=Number(e.target.value);setIndex(i);setLongitude(String(points[i][0]));setLatitude(String(points[i][1]));setError('');}}>{points.map((_,i)=><option key={i} value={i}>Vertex {i+1}</option>)}</select></label>
 <div role="group" aria-label="Review boundary corners">
 <button type="button" disabled={pending} onClick={()=>setIndex((index+points.length-1)%points.length)}>Previous geographic corner</button>
 <button type="button" disabled={pending} onClick={()=>setIndex((index+1)%points.length)}>Next geographic corner</button>
 <span aria-live="polite">Corner {index+1} of {points.length}</span>
 {pending&&<p>Apply or reset coordinate edits before selecting another corner.</p>}
 </div>
 <section aria-label="Selected corner edge measurements"><h4>Edges at corner {index+1}</h4>
 <p>Current boundary only; unapplied coordinate text is excluded. Approximate horizontal lengths, not slope-adjusted or verified survey quantities.</p>
 <table><thead><tr><th>Direction</th><th>Edge</th><th>Approximate length (m)</th></tr></thead><tbody>{edges.filter(edge=>edge.from===index+1||edge.to===index+1).map(edge=><tr key={edge.from}><td>{edge.to===index+1?'Incoming':'Outgoing'}</td><td>{edge.from} → {edge.to}</td><td>{edge.metres.toFixed(2)}</td></tr>)}</tbody></table></section>
 <label>Vertex longitude<input type="number" step="any" value={longitude} onChange={e=>setLongitude(e.target.value)} /></label>
 <label>Vertex latitude<input type="number" step="any" value={latitude} onChange={e=>setLatitude(e.target.value)} /></label>
 <button type="button" onClick={()=>{
 try {
 if(!longitude.trim()||!latitude.trim())throw Error('Enter both longitude and latitude.');
 const next=points.map((p,i)=>i===index?[Number(longitude),Number(latitude)] as [number,number]:p);
 const validated=parseRoofGeoJson(roofGeoJsonExport(next));setError('');onApply(validated);
 }catch(e){setError((e as Error).message);}
 }}>Apply geographic vertex</button>
 <p aria-live="polite">{pending?'Unapplied coordinate edits — the boundary and exports still use the current vertex.':'Coordinate fields match the current vertex.'}</p>
 <button type="button" disabled={!pending&&!error} onClick={()=>{setLongitude(String(points[index][0]));setLatitude(String(points[index][1]));setError('');}}>Reset coordinate fields</button>

 <button type="button" disabled={points.length>=500} onClick={()=>{
 try {
 if(!longitude.trim()||!latitude.trim())throw Error('Enter both longitude and latitude.');
 const next=[...points.slice(0,index+1),[Number(longitude),Number(latitude)] as [number,number],...points.slice(index+1)];
 const validated=parseRoofGeoJson(roofGeoJsonExport(next));setError('');onApply(validated);
 }catch(e){setError((e as Error).message);}
 }}>Insert geographic vertex after selected</button>
 <button type="button" disabled={points.length>=500} onClick={()=>{
 try {const next=insertGeographicMidpoint(points,index);setError('');onApply(next,index+1);}catch(e){setError((e as Error).message);}
 }}>Insert midpoint after selected</button>
 <p>Midpoint uses the current boundary, not unapplied coordinate fields. It splits the edge to the next vertex (or back to vertex 1). The new corner stays selected for adjustment; this is a tracing aid, not a surveyed point.</p>
 <p>To add a corner, enter its coordinates and insert it after the selected vertex. The entire boundary must remain valid.</p>
 <button type="button" disabled={points.length<=3||pending||removalBlocked} onClick={()=>{
 try {
  const next=points.filter((_,i)=>i!==index);
  const area=geographicArea(next),perimeter=geographicDistances(next).perimeterMetres;
  setRemoval({boundary:points,index,next,area,perimeter});setError('');
 }catch(e){setRemoval(null);setError((e as Error).message);}
 }}>Preview geographic vertex removal</button>
 {candidate&&<section aria-label="Preview vertex removal">
  <p>Remove corner {index+1}? The resulting footprint is approximately <strong>{candidate.area.toFixed(2)}</strong> m² with a perimeter of <strong>{candidate.perimeter.toFixed(2)}</strong> m. The outline is unchanged until you confirm.</p>
  <svg role="img" aria-label={`Roof comparison before removing corner ${index+1}`} viewBox="0 0 300 300" width="240" height="240" style={{maxWidth:'100%',height:'auto'}}>
   <polygon aria-label="Outline after removal" points={projectedCorners.filter((_,i)=>i!==index).map(point=>point.join(',')).join(' ')} fill="#dcefe7" stroke="#246b54" strokeWidth="2"/>
   <polygon aria-label="Current roof outline" points={projectedCorners.map(point=>point.join(',')).join(' ')} fill="none" stroke="#304b6b" strokeWidth="2" strokeDasharray="5 4"/>
   <circle aria-label="Corner to remove" cx={projectedCorners[index][0]} cy={projectedCorners[index][1]} r="5" fill="#b04410"/>
  </svg>
  <p>Dashed: current outline. Solid: outline after removal. The dot marks the corner to remove.</p>
  <button type="button" disabled={pending||removalBlocked} onClick={()=>{setRemoval(null);onApply(candidate.next);}}>Remove geographic vertex</button>
  <button type="button" onClick={()=>setRemoval(null)}>Cancel vertex removal</button>
 </section>}
 {error&&<p role="alert">{error}</p>}
 </details>;
}

function SinglePitchPreview({horizontalArea,points,importing,image}:{horizontalArea:number;points:[number,number][];importing:boolean;image?:GeographicImage}) {
 const [pitch,setPitch]=useState('');
 const [openings,setOpenings]=useState('');
 const [previousOpenings,setPreviousOpenings]=useState<string|null>(null);
 const [waste,setWaste]=useState('');
 const [unit,setUnit]=useState<GeographicPitchUnit>('degrees');
 let result:number|null=null;
 let invalid=false;
 if(pitch.trim()){
  try {result=geographicAssumedPitchArea(horizontalArea,unit,Number(pitch));}
  catch {invalid=true;}
 }
 const openingArea=Number(openings);
 const invalidOpenings=result!==null&&openings!==''&&(!Number.isFinite(openingArea)||openingArea<0||openingArea>result);
 const netArea=result===null||invalidOpenings?null:result-openingArea;
 const wastePercent=Number(waste);
 let withWaste:number|null=null;
 let invalidWaste=false;
 if(netArea!==null&&waste!==''){
  try {withWaste=geographicWasteAdjustedArea(netArea,wastePercent);}
  catch {invalidWaste=true;}
 }
 const reviewRecord=()=>geographicPitchPreviewRecord(points,unit,Number(pitch),openings===''?undefined:openingArea,waste===''?undefined:wastePercent,image);
 return <fieldset>
  <legend>Optional single-pitch preview</legend>
  <label>Pitch input unit <select value={unit} onChange={e=>{setUnit(e.target.value==='rise-per-12'?'rise-per-12':e.target.value==='percent'?'percent':'degrees');setPitch('');}}>
   <option value="degrees">Degrees</option><option value="percent">Percentage grade</option><option value="rise-per-12">Rise over 12</option>
  </select></label>
  <label>{unit==='degrees'?'Assumed pitch (degrees)':unit==='percent'?'Assumed grade (%)':'Rise per 12 units of horizontal run'} <input type="number" min="0" step="any" value={pitch} onChange={e=>setPitch(e.target.value)} aria-invalid={invalid}/></label>
  {unit==='percent'&&<p>Percentage grade is rise divided by horizontal run × 100. A 1 m rise over 1 m of run is 100%.</p>}
  {invalid&&<p role="alert">{unit==='degrees'?'Enter a pitch from 0 to less than 90 degrees.':unit==='percent'?'Enter a non-negative percentage grade within the calculation range.':'Enter a non-negative rise within the calculation range.'}</p>}
  <p aria-live="polite">{result!==null&&<>Approximate pitched surface: <strong>{result.toFixed(2)}</strong> m²</>}</p>
  {result!==null&&<>
   <label>Total opening area measured on the roof surface (m²) <input type="number" min="0" step="any" value={openings} onChange={e=>{setOpenings(e.target.value);setPreviousOpenings(null);}} aria-invalid={invalidOpenings}/></label>
   {invalidOpenings?<p role="alert">Opening area must be between zero and the gross pitched surface area.</p>:openings!==''&&<p aria-live="polite">Approximate net surface after openings: <strong>{(result-openingArea).toFixed(2)}</strong> m²</p>}
   <p>Enter the combined area of openings in the roof plane. The net preview excludes waste and is included in the review download when supplied. It is not saved to the project or used in estimates.</p>
  </>}
  {result!==null&&<OpeningAreaCalculator grossArea={result} currentArea={openingArea} onApply={area=>{if(Number(openings)!==area){setPreviousOpenings(openings);setOpenings(String(area));}}}/>}
  {result!==null&&previousOpenings!==null&&<button type="button" onClick={()=>{setOpenings(previousOpenings);setPreviousOpenings(null);}}>Undo last calculated opening deduction</button>}
  {netArea!==null&&<>
   <label>Optional waste allowance (%) <input type="number" min="0" max="100" step="any" value={waste} onChange={e=>setWaste(e.target.value)} aria-invalid={invalidWaste}/></label>
   {invalidWaste?<p role="alert">Enter a waste allowance between 0% and 100% that keeps the result within range.</p>:waste!==''&&withWaste!==null&&<p aria-live="polite">Approximate area including waste: <strong>{withWaste.toFixed(2)}</strong> m²</p>}
   <p>Applies to the surface remaining after entered openings. Area preview before pack rounding. The allowance and result are included in the review download when entered, but are not saved to the project.</p>
  </>}
  {netArea!==null&&!invalidWaste&&<PackCoveragePreview area={withWaste??netArea} importing={importing} reviewRecord={reviewRecord}/>}
  <button type="button" disabled={importing||result===null||invalidOpenings||invalidWaste} onClick={()=>{
   if(importing||result===null||invalidOpenings||invalidWaste)return;
   downloadPreviewJson('preliminary-geographic-pitch-preview.json',reviewRecord());
  }}>Download preliminary pitch preview JSON</button>
  <p>Assumes one uniform pitch across the whole footprint. Gross area before openings or waste. Preview only. The separate download records the assumption and current boundary for review; the pitch and result are not saved to the project or used in estimates. Replacing or restoring a boundary clears the pitch assumption.</p>
 </fieldset>;
}

function OpeningAreaCalculator({grossArea,currentArea,onApply}:{grossArea:number;currentArea:number;onApply:(area:number)=>void}) {
 const [shape,setShape]=useState<'rectangle'|'circle'|'ellipse'>('rectangle');
 const [dimensionUnit,setDimensionUnit]=useState<'m'|'mm'>('m');
 const [length,setLength]=useState('');
 const [width,setWidth]=useState('');
 const [count,setCount]=useState('1');
 const scale=dimensionUnit==='mm'?1000:1;
 const dimensions=(shape==='circle'?[Number(length)]:[Number(length),Number(width)]).map(value=>value/scale);
 const quantity=Number(count);
 const area=(shape==='circle'?Math.PI*(dimensions[0]/2)**2:shape==='ellipse'?Math.PI*(dimensions[0]/2)*(dimensions[1]/2):dimensions[0]*dimensions[1])*quantity;
 const valid=dimensions.every(value=>Number.isFinite(value)&&value>0)&&Number.isSafeInteger(quantity)&&quantity>0&&Number.isFinite(area)&&area>0&&area<=grossArea;
 const combined=currentArea+area;
 const canAdd=valid&&Number.isFinite(currentArea)&&currentArea>=0&&combined<=grossArea;
 const remaining=currentArea-area;
 const canSubtract=valid&&Number.isFinite(currentArea)&&currentArea<=grossArea&&remaining>=0;
 const applyAndClear=(next:number)=>{onApply(next);setLength('');setWidth('');setCount('1');};

 return <details>
  <summary>Calculate area for matching openings</summary>
  <label>Opening shape <select value={shape} onChange={e=>{setShape(e.target.value==='circle'?'circle':e.target.value==='ellipse'?'ellipse':'rectangle');setLength('');setWidth('');}}>
   <option value="rectangle">Rectangular</option><option value="circle">Circular</option><option value="ellipse">Elliptical</option>
  </select></label>
  <label>Opening dimension unit <select value={dimensionUnit} onChange={e=>{setDimensionUnit(e.target.value==='mm'?'mm':'m');setLength('');setWidth('');}}>
   <option value="m">Metres</option><option value="mm">Millimetres</option>
  </select></label>
  <label>{shape==='circle'?'Opening diameter along roof':shape==='ellipse'?'First full axis along roof':'Opening length along roof'} ({dimensionUnit}) <input type="number" min="0" step="any" value={length} onChange={e=>setLength(e.target.value)}/></label>
  {shape!=='circle'&&<label>{shape==='ellipse'?'Second full axis along roof':'Opening width along roof'} ({dimensionUnit}) <input type="number" min="0" step="any" value={width} onChange={e=>setWidth(e.target.value)}/></label>}
  <label>Number of matching openings <input type="number" min="1" step="1" value={count} onChange={e=>setCount(e.target.value)}/></label>
  {valid&&<p>Combined opening area: {area.toFixed(2)} m²</p>}
  <button type="button" disabled={!valid} onClick={()=>{if(valid)onApply(area);}}>Use calculated opening area</button>
  <button type="button" disabled={!canAdd} onClick={()=>{if(canAdd)applyAndClear(combined);}}>Add calculated area to opening deduction</button>
  <button type="button" disabled={!canSubtract} onClick={()=>{if(canSubtract)applyAndClear(remaining);}}>Subtract calculated area from opening deduction</button>
  {valid&&!canAdd&&<p>Adding this group requires a valid current deduction and a combined area no greater than gross surface.</p>}
  <p>Use positive roof-plane dimensions and a whole number of openings. The total cannot exceed gross surface area. Use replaces the current deduction. Add or Subtract adjusts the current deduction and clears the dimensions to prevent an accidental repeat. Subtract cannot make the deduction negative.</p>
 </details>;
}

function downloadPreviewJson(filename:string,record:object) {
 const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
 const link=document.createElement('a');link.href=url;link.download=filename;
 document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function PackCoveragePreview({area,importing,reviewRecord}:{area:number;importing:boolean;reviewRecord:()=>ReturnType<typeof geographicPitchPreviewRecord>}) {
 const [coverage,setCoverage]=useState('');
 const [stock,setStock]=useState('');
 const [price,setPrice]=useState('');
 const [minimum,setMinimum]=useState('');
 const [multiple,setMultiple]=useState('');
 const stockCount=Number(stock);
 const validStock=Number.isSafeInteger(stockCount)&&stockCount>=0;
 const coverageM2=Number(coverage);
 const packs=roofWholePackCount(area,coverageM2)??NaN;
 const additionalPacks=Math.max(0,packs-stockCount);
 const minimumPacks=Number(minimum);
 const validMinimum=minimum===''||(Number.isSafeInteger(minimumPacks)&&minimumPacks>0);
 const supplierPacks=additionalPacks===0?0:Math.max(additionalPacks,minimumPacks);
 const orderMultiple=multiple===''?1:Number(multiple);
 const remainder=supplierPacks%orderMultiple;
 const roundedSupplierPacks=remainder===0?supplierPacks:supplierPacks+(orderMultiple-remainder);
 const validMultiple=multiple===''||(Number.isSafeInteger(orderMultiple)&&orderMultiple>0&&Number.isSafeInteger(roundedSupplierPacks));
 const pricePence=parseRoofPackPricePence(price);
 const costPence=additionalPacks*(pricePence??0);
 const supplierCostPence=supplierPacks*(pricePence??0);
 const roundedSupplierCostPence=roundedSupplierPacks*(pricePence??0);
 const validPrice=pricePence!==null&&Number.isSafeInteger(costPence)&&(!validMinimum||Number.isSafeInteger(supplierCostPence))&&(!validMinimum||!validMultiple||Number.isSafeInteger(roundedSupplierCostPence));
 const totalCoverage=packs*coverageM2;
 const surplus=Math.max(0,totalCoverage-area);
 const valid=Number.isFinite(coverageM2)&&coverageM2>0&&Number.isSafeInteger(packs)&&Number.isFinite(totalCoverage);
 return <details>
  <summary>Preview whole packs from product coverage</summary>
  <label>Effective coverage per pack (m²) <input type="number" min="0" step="any" value={coverage} onChange={e=>{
   const next=e.target.value;
   if(Number(next)!==coverageM2){setStock('');setPrice('');setMinimum('');setMultiple('');}
   setCoverage(next);
  }} aria-invalid={coverage!==''&&!valid}/></label>
  {coverage!==''&&(valid?<div aria-live="polite">
   <p>Indicative whole packs: <strong>{packs}</strong></p>
   <p>Coverage from whole packs: <strong>{totalCoverage.toFixed(2)}</strong> m²</p>
   <p>Extra coverage from pack rounding: <strong>{surplus.toFixed(2)}</strong> m²</p>
   <label>Optional usable packs already on hand <input type="number" min="0" step="1" value={stock} onChange={e=>setStock(e.target.value)} aria-invalid={stock!==''&&!validStock}/></label>
   {stock!==''&&(validStock?<p>Indicative additional packs needed: <strong>{additionalPacks}</strong></p>:<p role="alert">Enter a non-negative whole number of usable packs.</p>)}

   {validStock&&<>
    <label>Optional supplier minimum (packs) <input type="number" min="1" step="1" value={minimum} onChange={e=>setMinimum(e.target.value)} aria-invalid={!validMinimum}/></label>
    {!validMinimum?<p role="alert">Enter a positive whole number of packs.</p>:minimum!==''&&<p>Indicative packs to buy with supplier minimum: <strong>{supplierPacks}</strong></p>}
    <label>Optional supplier order multiple (packs) <input type="number" min="1" step="1" value={multiple} onChange={e=>setMultiple(e.target.value)} aria-invalid={validMinimum&&!validMultiple}/></label>
    {validMinimum&&(!validMultiple?<p role="alert">Enter a positive whole pack multiple that keeps the order quantity within range.</p>:multiple!==''&&<p>Indicative packs to buy in supplier multiples: <strong>{roundedSupplierPacks}</strong></p>)}
    <label>Optional pack price excluding VAT (£) <input inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)} aria-invalid={price!==''&&!validPrice}/></label>
    {price!==''&&(validPrice?<p>Indicative cost for additional packs: <strong>£{Math.floor(costPence/100)}.{String(costPence%100).padStart(2,'0')}</strong> excluding VAT</p>:<p role="alert">Enter a non-negative price with up to two decimal places and a total within range.</p>)}
    {minimum!==''&&validMinimum&&validPrice&&<p>Indicative cost with supplier minimum: <strong>£{Math.floor(supplierCostPence/100)}.{String(supplierCostPence%100).padStart(2,'0')}</strong> excluding VAT</p>}
    {multiple!==''&&validMinimum&&validMultiple&&validPrice&&<p>Indicative cost in supplier multiples: <strong>£{Math.floor(roundedSupplierCostPence/100)}.{String(roundedSupplierCostPence%100).padStart(2,'0')}</strong> excluding VAT</p>}
    <p>Blank stock counts as zero. Cost covers packs only and excludes delivery and labour.</p>
   </>}
   <button type="button" disabled={importing||!validStock||!validMinimum||!validMultiple||(price!==''&&!validPrice)} onClick={()=>{
    if(importing||!valid||!validStock||!validMinimum||!validMultiple||(price!==''&&!validPrice))return;
    downloadPreviewJson('preliminary-roof-pack-review.json',{
     ...reviewRecord(),
     packPreview:{
      effectiveCoveragePerPackM2:coverageM2,requiredAreaM2:area,wholePacks:packs,
      totalCoverageM2:totalCoverage,extraCoverageM2:surplus,usablePacksOnHand:stockCount,additionalPacks,
      ...(price===''?{}:{currency:'GBP',packPricePenceExcludingVat:pricePence,additionalCostPenceExcludingVat:costPence}),
      ...(minimum===''?{}:{supplierMinimumPacks:minimumPacks,packsToBuyWithMinimum:supplierPacks,...(price===''?{}:{costWithMinimumPenceExcludingVat:supplierCostPence})}),
      ...(multiple===''?{}:{supplierOrderMultiplePacks:orderMultiple,packsToBuyInSupplierMultiples:roundedSupplierPacks,...(price===''?{}:{costInSupplierMultiplesPenceExcludingVat:roundedSupplierCostPence})}),
      limitations:'Indicative only; excludes layout, delivery and labour. Not an approved takeoff, quote or order.',
     },
    });
   }}>Download preliminary pack review JSON</button>
  </div>:<p role="alert">Enter positive coverage that produces a valid pack count.</p>)}
  <p>Divides the roof surface after openings and any waste allowance by the entered effective coverage, then rounds up. Extra coverage is above the area already adjusted for waste. Changing coverage clears the stock count, price and supplier order rules. Only count usable packs with the same effective coverage. Verify product coverage and layout separately. The separate pack review download records this calculation. It does not change estimates or orders.</p>
 </details>;
}

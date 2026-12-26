import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { geographicArea, geographicDistances, geographicBearings, geographicMeasurementRecord, geographicMeasurementCsv, geographicPitchPreviewRecord } from "../src/roof-geojson.ts";
import { measureRoofPlan } from "../src/roof-plan-geometry.ts";
import { preliminaryFootprint } from "../src/tender.ts";
import { tenderXlsx } from "../src/tender-xlsx.ts";
import { compareTenderOptions } from "../src/commercial.ts";
import { renderReport } from "../server/report.ts";
import { fixture, roofData } from "./tender-fixture.ts";

type Point = [number, number];
type Reference = { areaM2: number; perimeterM: number; edgeLengthsM: number[]; initialBearingsDegrees: number[] };
type Case = { name: string; points: Point[]; sphere: Reference; ellipsoid: Reference; linearLonLatAreaM2: number };
const cases: Case[] = JSON.parse(readFileSync(new URL("./fixtures/measurement-benchmark.json", import.meta.url), "utf8")).cases;
function close(actual:number, expected:number, tolerance:number, label:string) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual-expected)<=tolerance, `${label}: ${actual} vs ${expected}, tolerance ${tolerance}`);
}
function bearingDifference(actual:number,expected:number) {
 return Math.abs(((actual-expected+540)%360)-180);
}
function storedZipFile(bytes:Uint8Array,name:string) {
 const b=Buffer.from(bytes);let p=0;
 while(p+30<=b.length && b.readUInt32LE(p)===0x04034b50){
  assert.equal(b.readUInt16LE(p+8),0,"Expected stored ZIP member");
  const size=b.readUInt32LE(p+18),nameLen=b.readUInt16LE(p+26),extraLen=b.readUInt16LE(p+28);
  const fileName=b.subarray(p+30,p+30+nameLen).toString("utf8");
  const start=p+30+nameLen+extraLen,end=start+size;
  assert.ok(end<=b.length,"Truncated ZIP member");
  if(fileName===name)return b.subarray(start,end).toString("utf8");
  p=end;
 }
 throw Error("Workbook member not found");
}

test("independent regional synthetic measurement references agree with the documented spherical model, not ellipsoidal survey certification",()=>{
 for(const c of cases){
  const area=geographicArea(c.points), distances=geographicDistances(c.points),bearings=geographicBearings(c.points);
  // Frozen independent 65-digit exact linear-coordinate area vs approximate trapezoid method.
  close(area,c.linearLonLatAreaM2,0.0001,c.name+" linear area");
  // Independent PROJ sphere integrates geodesic edges; difference includes edge convention.
  close(area,c.sphere.areaM2,0.001,c.name+" spherical geodesic area");
  close(distances.perimeterMetres,c.sphere.perimeterM,0.00001,c.name+" spherical perimeter");
  distances.edges.forEach((edge,i)=>close(edge.metres,c.sphere.edgeLengthsM[i]!,0.00001,c.name+" edge "+i));
  bearings.forEach((bearing,i)=>assert.ok(bearingDifference(bearing.degrees,c.sphere.initialBearingsDegrees[i]!)<0.00001,c.name+" bearing "+i));
  // These bounds describe only these six vectors. They are not general accuracy guarantees.
  assert.ok(Math.abs(area/c.ellipsoid.areaM2-1)<0.008,c.name+" WGS84 area model divergence");
  assert.ok(Math.abs(distances.perimeterMetres/c.ellipsoid.perimeterM-1)<0.006,c.name+" WGS84 perimeter model divergence");
  const json=JSON.parse(geographicMeasurementRecord(c.points));
  const rows=geographicMeasurementCsv(c.points).trim().split("\r\n").map(row=>row.split(","));
  assert.equal(json.status,"preliminary-unverified");
  assert.equal(json.methods.earthRadiusMetres,6371008.8);
  assert.equal(json.geometry.type,"Polygon");
  close(json.footprintAreaSquareMetres,c.linearLonLatAreaM2,0.0001,c.name+" JSON area");
  const areaCsv=rows.find(r=>r[0]==="footprint_area")!;
  assert.equal(areaCsv[8],"m2");
  assert.equal(areaCsv[10],"EPSG:4326");
  assert.equal(areaCsv[11],"preliminary-unverified");
  close(Number(areaCsv[7]),c.linearLonLatAreaM2,0.0001,c.name+" CSV area");
  close(Number(rows.find(r=>r[0]==="perimeter")![7]),c.sphere.perimeterM,0.00001,c.name+" CSV perimeter");
 }
});

test("independent 3-4-5 pitch geometry, roof-plane opening deductions, and sequential waste reconcile without reusing estimate basis",()=>{
 const uk=cases[0]!,horizontal=uk.linearLonLatAreaM2;
 const gross=horizontal*5/4,opening=2*2*3,net=gross-opening,adjusted=net*9/8;
 for(const [unit,value] of [["rise-per-12",9],["percent",75],["degrees",36.86989764584402]] as const){
  const record=geographicPitchPreviewRecord(uk.points,unit,value,opening,12.5);
  close(record.horizontalAreaM2,horizontal,0.0001,"horizontal");
  close(record.grossSurfaceAreaM2,gross,0.0002,"gross");
  close(record.netSurfaceAreaM2!,net,0.0002,"net after roof-plane openings");
  close(record.areaIncludingWasteM2!,adjusted,0.0003,"waste after openings");
  assert.equal(record.status,"preliminary-unverified");
  assert.equal(record.openingSurfaceAreaM2,12);
 }
 // Independent L shape = 20×10 minus 8×4, then × 1.25 pitched; perimeter = 60.
 const sketch=measureRoofPlan([{x:0,y:0},{x:200,y:0},{x:200,y:60},{x:120,y:60},{x:120,y:100},{x:0,y:100}],
  {pointA:{x:0,y:0},pointB:{x:100,y:0},actualDistanceMetres:10},36.86989764584402);
 close(sketch.planAreaM2,168,1e-9,"calibrated L horizontal");
 close(sketch.perimeterM,60,1e-9,"calibrated L perimeter");
 close(sketch.surfaceAreaM2!,210,1e-9,"calibrated L pitch");
 assert.throws(()=>geographicPitchPreviewRecord(uk.points,"percent",75,gross+1,12.5),/Opening area/);
});

test("independent reference quantity and separately rounded penny totals reconcile server estimate and actual XLSX cells; draft remains unapprovable",async()=>{
 const f=fixture();
 try {
  const points=cases[0]!.points;
  const outline=JSON.stringify({type:"Polygon",coordinates:[[...points,points[0]]]});
  const r=f.save("roof",{...roofData,previousId:f.roof.id,geographicOutline:outline});
  const pitch=geographicPitchPreviewRecord(points,"rise-per-12",9,12,12.5);
  const base=f.estimateData.lines[0]!;
  const line={...base,basis:"survey-footprint",quantity:pitch.areaIncludingWasteM2,rate:"23.45",waste:12.5,
   surveyAdoption:{acknowledged:true,roofRevisionId:r.id,note:"Independent synthetic benchmark screening only"}};
  const estimate=f.save("estimate",{...f.estimateData,lines:[line],contingency:7,margin:17,vat:20});
  // Independent Decimal half-up references, from 229.3860770683974 m² (fixture):
  // 229.386 -> 258.059 (12.5% waste rounded to .001); £23.45 × 258.059 etc.
  const p=estimate.data.pricing,l=p.lines[0];
  assert.equal(preliminaryFootprint(r),229.386);
  assert.equal(l.quantity,"229.386");
  assert.equal(l.quantityMilli,258059);
  assert.equal(l.extendedPence,605148);
  assert.equal(p.directPence,605148);
  assert.equal(p.contingencyPence,42360);
  assert.equal(p.costPence,647508);
  assert.equal(p.netPence,780130);
  assert.equal(p.vatPence,156026);
  assert.equal(p.grossPence,936156);
  assert.equal(l.roofRevision,r.id);
  assert.equal(l.surveyAdoption.note,line.surveyAdoption.note);
  assert.notEqual(Number(l.quantity),pitch.areaIncludingWasteM2);
  assert.equal(r.data.area,100);
  assert.equal(f.estimate.data.pricing.lines[0].quantityMilli,110000);
  const xml=storedZipFile(tenderXlsx(p,"Synthetic measurement benchmark","Draft screening"),"xl/worksheets/sheet1.xml");
  const cells:Record<string,string>={"D6":"258.059","E6":"12.5","F6":"23.45","G6":"6051.48","K6":"229.386",
   "B7":"6051.48","B9":"423.6","B12":"7801.3","B14":"1560.26","B15":"9361.56"};
  for(const [ref,value] of Object.entries(cells))assert.ok(xml.includes(`<c r="${ref}"><v>${value}</v></c>`),"missing reconciled workbook cell "+ref+"="+value);
  assert.ok(xml.includes(`<c r="L6" t="inlineStr"><is><t>${r.id}</t></is></c>`));
  assert.ok(xml.includes(`<c r="M6" t="inlineStr"><is><t>${line.surveyAdoption.note}</t></is></c>`));
  assert.ok(xml.includes("Approximate WGS84 horizontal footprint"));
  assert.equal(compareTenderOptions([estimate],[r,f.annexe],[f.material])[0]!.comparable,false);
  const doc=f.save("document",{type:"quotation",estimateId:estimate.data.entityId,title:"Independent synthetic benchmark quotation"});
  assert.throws(()=>f.save("approval",{documentId:doc.id,note:"Synthetic approval rejection",attest:true},f.reviewer),/draft-only/);
  mkdirSync("artifacts",{recursive:true});
  writeFileSync("artifacts/measurement-benchmark-quotation.pdf",await renderReport(f.store,doc));
 } finally { f.store.close(); }
});

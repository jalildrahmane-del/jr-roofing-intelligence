import test from "node:test";
import assert from "node:assert/strict";
import { fixture, roofData } from "./tender-fixture.ts";
import { preliminaryFootprint, calculate } from "../src/tender.ts";
import { compareTenderOptions } from "../src/commercial.ts";
import { geographicArea, parseRoofGeoJson } from "../src/roof-geojson.ts";
import { tenderXlsx } from "../src/tender-xlsx.ts";
import { renderReport } from "../server/report.ts";
import { mkdirSync, writeFileSync } from "node:fs";

const outline=JSON.stringify({type:"Polygon",coordinates:[[[-0.4,51.8],[-0.3999,51.8],[-0.3999,51.8001],[-0.4,51.8001],[-0.4,51.8]]]});
const adopt=(r:{id:string})=>({acknowledged:true,roofRevisionId:r.id,note:"Synthetic horizontal screening only"});
test("explicit draft footprint adoption is server-derived, revision-bound, round-trips and never changes existing estimates", async()=>{
 const f=fixture();
 try {
  const r=f.save("roof",{...roofData,previousId:f.roof.id,geographicOutline:outline});
  const base=f.estimateData.lines[0]!;
  const line={...base,basis:"survey-footprint",quantity:999999, surveyAdoption:{...adopt(r),unexpected:"forged"}, waste:10};
  const expected=Math.round(geographicArea(parseRoofGeoJson(outline))*1000)/1000;
  assert.equal(preliminaryFootprint(r),expected);
  const newEstimate=f.save("estimate",{...f.estimateData,lines:[line]});
  const l=newEstimate.data.pricing.lines[0];
  assert.equal(l.quantity,String(expected));
  assert.equal(l.quantityMilli,Math.round(expected*1100));
  assert.equal(l.extendedPence,l.quantityMilli*2);
  assert.equal(l.roofRevision,r.id);
  assert.deepEqual(l.surveyAdoption,adopt(r));
  assert.equal(r.data.area,100);
  assert.equal(f.estimate.data.pricing.lines[0].quantityMilli,110000);
  const comparison=compareTenderOptions([newEstimate],[r,f.annexe],[f.material])[0]!;
  assert.equal(comparison.comparable,false);
  assert.ok(comparison.warnings.some(w=>w.includes("draft only")));
  const doc=f.save("document",{type:"quotation",title:"Preliminary screening quotation",estimateId:newEstimate.data.entityId});
  assert.throws(()=>f.save("approval",{documentId:doc.id,note:"Synthetic approval attempt",attest:true},f.reviewer),/draft-only/);
  const bytes=await renderReport(f.store,doc);
  assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
  mkdirSync("artifacts",{recursive:true});
  writeFileSync("artifacts/preliminary-footprint-quote.pdf",bytes);
  const workbook=new TextDecoder().decode(tenderXlsx(newEstimate.data.pricing,"Synthetic project","Draft"));
  assert.ok(workbook.includes("Approximate WGS84 horizontal footprint"));
  assert.ok(workbook.includes("before approval"));
  assert.ok(workbook.includes(r.id));
  assert.ok(workbook.includes(adopt(r).note));
  const r2=f.save("roof",{...roofData,previousId:r.id,geographicOutline:outline});
  assert.throws(()=>f.save("estimate",{...f.estimateData,previousId:newEstimate.id,lines:[line]}),/Confirm the current roof revision/);
  const next=f.save("estimate",{...f.estimateData,previousId:newEstimate.id,lines:[{...line,surveyAdoption:adopt(r2)}]});
  assert.equal(next.data.pricing.lines[0].roofRevision,r2.id);
  assert.equal(doc.data.snapshot.estimates.find((e:any)=>e.id===newEstimate.id).data.pricing.lines[0].roofRevision,r.id);
 } finally { f.store.close(); }
});
test("missing explicit review, missing/invalid geometry, wrong unit and unrelated roof all fail closed",()=>{
 const f=fixture();
 try {
  const r=f.save("roof",{...roofData,previousId:f.roof.id,geographicOutline:outline});
  const line={...f.estimateData.lines[0],basis:"survey-footprint",surveyAdoption:adopt(r)};
  const save=(l:any)=>f.save("estimate",{...f.estimateData,lines:[l]});
  for(const bad of [
   {...line,surveyAdoption:undefined},
   {...line,surveyAdoption:{...adopt(r),acknowledged:"true"}},
   {...line,surveyAdoption:{...adopt(r),note:" "}},
   {...line,surveyAdoption:{...adopt(r),note:"a".repeat(301)}},
   {...line,unit:"m",materialId:""},
   {...line,roofId:""},
   {...line,roofId:"unknown"},
   {...line,roofId:f.annexe.data.entityId,surveyAdoption:adopt(f.annexe)},
  ]) assert.throws(()=>save(bad));
  assert.throws(()=>calculate([line],0,0,0,[{...r,data:{...r.data,geographicOutline:{type:"Point"}}}],[f.material]));
  const manual=save({...line,basis:"measured",quantity:25});
  assert.equal(manual.data.pricing.lines[0].quantity,"25");
  assert.equal(manual.data.pricing.lines[0].surveyAdoption,undefined);
 } finally { f.store.close(); }
});

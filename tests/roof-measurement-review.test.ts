import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { fixture, roofData } from "./tender-fixture.ts";
import { roofMeasurementReview } from "../src/roof-measurement-review.ts";
import { roofEvidenceSummary } from "../src/survey-intelligence.ts";
import { renderReport } from "../server/report.ts";
import type { RecordItem } from "../src/model.ts";

const geographicOutline = JSON.stringify({ type: "Polygon", coordinates: [[
  [-0.4, 51.8], [-0.3999, 51.8], [-0.3999, 51.8001], [-0.4, 51.8001], [-0.4, 51.8],
]] });
const roofPlan = JSON.stringify({
  vertices: [{x:0,y:0},{x:20,y:0},{x:20,y:10},{x:0,y:10}],
  calibrationPoints: [{x:0,y:0},{x:10,y:0}],
  actualDistanceMetres: 10, pitchDegrees: 60, status: "preliminary-unverified",
});
const referenceImageRecord = JSON.stringify({
  format:"jr-reference-image",version:1,status:"preliminary-unverified",crs:"EPSG:4326",orientation:"north-up",
  image:{name:"synthetic-source.png",mimeType:"image/png",bytes:100,width:10,height:10,sha256:"b".repeat(64)},
  bounds:{west:-0.401,south:51.799,east:-0.398,north:51.802},
  sourceReference:"SYNTHETIC-IMAGE-EVIDENCE",imageDate:"2026-10-01",rightsAndAlignmentNotes:"Synthetic fixture",
});

test("saved measurement review separates entered area, outline and calibrated sketch and verifies provenance compatibility",()=>{
  const f=fixture();
  try {
    assert.equal(roofMeasurementReview(f.roof),null);
    const revised=f.save("roof",{...roofData,previousId:f.roof.id,geographicOutline,roofPlan,referenceImageRecord});
    const evidence=roofMeasurementReview(revised)!;
    assert.equal(evidence.roofRevisionId,revised.id);
    assert.equal(evidence.status,"preliminary-unverified");
    assert.equal(evidence.rows.find(row=>row.label.startsWith("Entered roof area"))?.value,"100 m²");
    assert.equal(evidence.rows.find(row=>row.label.startsWith("Sketch horizontal area"))?.value,"200 m²");
    assert.equal(evidence.rows.find(row=>row.label.startsWith("Sketch gross"))?.value,"400 m² at 60 degrees");
    assert.ok(evidence.rows.some(row=>row.label.startsWith("WGS84 horizontal footprint")));
    assert.ok(evidence.rows.some(row=>row.label.includes("asserted, image not stored")&&row.value==="b".repeat(64)));
    const summary=roofEvidenceSummary(f.store.snapshot(f.author).records).find(roof=>roof.roofId===f.roof.data.entityId)!;
    assert.deepEqual(summary.measurementReview,evidence);
    assert.equal(summary.area,100);
    assert.equal(f.estimate.data.pricing.lines[0].quantityMilli,110000);
    // Removing the outline while retaining prior asserted provenance never implies useable alignment.
    const cleared=f.save("roof",{...roofData,previousId:revised.id,geographicOutline:null,roofPlan:null});
    const stale=roofMeasurementReview(cleared)!;
    assert.match(stale.rows.at(-1)!.value,/unavailable or does not cover/);
    assert.equal(stale.rows.some(row=>row.label.includes("SHA-256")),false);
  } finally {f.store.close();}
});

test("invalid historical measurements produce an explicit unavailable review instead of silently trusting invalid values",()=>{
  const invalid:RecordItem={id:"r",pid:"p",kind:"roof",author:"a",createdAt:"2026-01-01T00:00:00Z",
    data:{area:10,geographicOutline:{type:"Point"},roofPlan:{planAreaM2:999}}};
  const review=roofMeasurementReview(invalid)!;
  assert.ok(review.rows.some(row=>row.value.includes("saved geometry cannot be validated")));
  assert.ok(review.rows.some(row=>row.value.includes("saved geometry or calibration cannot be validated")));
  assert.ok(!JSON.stringify(review).includes("999"));
});

test("survey and quotation capture server-derived measurement evidence; prior PDFs do not acquire new measurement claims",async()=>{
  const f=fixture();
  try {
    const prior=f.save("document",{type:"survey",title:"Prior synthetic survey"});
    const revised=f.save("roof",{...roofData,name:"Synthetic measurement test",previousId:f.roof.id,geographicOutline,roofPlan,referenceImageRecord});
    const survey=f.save("document",{type:"survey",title:"Synthetic measurement evidence survey",measurementReviews:[{value:"FORGED MEASUREMENT"}]});
    const quote=f.save("document",{type:"quotation",title:"Synthetic measurement evidence quotation",estimateId:f.estimate.data.entityId});
    assert.deepEqual(survey.data.measurementReviews,[roofMeasurementReview(revised)]);
    assert.deepEqual(quote.data.measurementReviews,survey.data.measurementReviews);
    assert.equal(prior.data.measurementReviews.length,0);
    const cleared=f.save("roof",{...roofData,previousId:revised.id,geographicOutline:null,roofPlan:null,referenceImageRecord:null});
    assert.equal(roofMeasurementReview(cleared),null);
    assert.equal(survey.data.measurementReviews[0]!.roofRevisionId,revised.id);
    mkdirSync("artifacts",{recursive:true});
    for (const [name,doc] of [["measurement-survey",survey],["measurement-quote",quote],["measurement-prior",prior]] as const) {
      const bytes=await renderReport(f.store,doc);
      assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
      writeFileSync("artifacts/"+name+".pdf",bytes);
    }
  } finally { f.store.close(); }
});

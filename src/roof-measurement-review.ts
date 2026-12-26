import { geographicArea, geographicDistances, parseRoofGeoJson } from "./roof-geojson.ts";
import { measureRoofPlan } from "./roof-plan-geometry.ts";
import { parseRoofPlan } from "./roof-plan-record.ts";
import { parseStoredReferenceImageRecord } from "./reference-image-record.ts";
import type { RecordItem } from "./model.ts";

/** Review-only presentation of saved data. Never change entered roof areas or estimating quantities. */
export type RoofMeasurementReview = {
  version: 1;
  roofRevisionId: string;
  status: "preliminary-unverified";
  rows: { label: string; value: string }[];
  limitations: string;
};
const limitations = "Review only. The entered roof area may use a different measurement basis. Compare the sources and independently verify quantities before use. Preliminary measurements do not update estimates automatically or certify the survey. Explicit adoption of the saved geographic footprint is draft-only. No openings or waste applied.";
const metres = (value: number, unit: string) => value.toLocaleString("en-GB", { maximumFractionDigits: 3 }) + " " + unit;

export function roofMeasurementReview(roof: RecordItem): RoofMeasurementReview | null {
  const d = roof.data;
  if (!d.geographicOutline && !d.roofPlan && !d.referenceImageRecord) return null;
  const rows: RoofMeasurementReview["rows"] = [];
  const add = (label: string, value: string) => rows.push({label, value});
  const entered = Number(d.area);
  add("Entered roof area (basis to verify)", Number.isFinite(entered) && entered > 0 ? metres(entered, "m²") : "Not recorded");
  let points: [number, number][] | null = null;
  if (d.geographicOutline) {
    try {
      points = parseRoofGeoJson(JSON.stringify(d.geographicOutline));
      add("WGS84 horizontal footprint (spherical, approximate)", metres(geographicArea(points), "m²"));
      add("WGS84 horizontal perimeter (spherical, approximate)", metres(geographicDistances(points).perimeterMetres, "m"));
    } catch {
      points = null;
      add("Geographic outline", "Unavailable: saved geometry cannot be validated");
    }
  }
  if (d.roofPlan) {
    try {
      const plan = parseRoofPlan(JSON.stringify(d.roofPlan));
      if (!plan) throw Error("Missing plan");
      const measurement = measureRoofPlan(plan.vertices, {
        pointA: plan.calibrationPoints[0], pointB: plan.calibrationPoints[1], actualDistanceMetres: plan.actualDistanceMetres,
      }, plan.pitchDegrees ?? undefined);
      add("Sketch horizontal area (calibrated, preliminary)", metres(measurement.planAreaM2, "m²"));
      add("Sketch horizontal perimeter (calibrated, preliminary)", metres(measurement.perimeterM, "m"));
      add("Sketch calibration dimension (user-supplied)", metres(plan.actualDistanceMetres, "m"));
      add("Sketch gross single-pitch surface (preliminary)", measurement.surfaceAreaM2 === null
        ? "Not calculated: no assumed pitch"
        : metres(measurement.surfaceAreaM2, "m²") + " at " + metres(plan.pitchDegrees!, "degrees"));
    } catch {
      add("Calibrated sketch", "Unavailable: saved geometry or calibration cannot be validated");
    }
  }
  if (d.referenceImageRecord) {
    try {
      if (!points) throw Error("Missing outline");
      const source = parseStoredReferenceImageRecord(JSON.stringify(d.referenceImageRecord), points);
      add("Aerial reference record (asserted, unverified)", source.image.name);
      add("Aerial source and capture date (user-supplied)", (source.sourceReference || "Not supplied") + " / " + (source.imageDate || "Unknown"));
      add("Aerial source SHA-256 (asserted, image not stored)", source.image.sha256);
      const b = source.bounds;
      add("Aerial WGS84 bounds (west, south, east, north)", [b.west,b.south,b.east,b.north].join(", "));
      add("Aerial rights and alignment notes (unverified)", source.rightsAndAlignmentNotes || "Not supplied");
    } catch {
      add("Aerial reference record", "Saved provenance is unavailable or does not cover the current outline; review the original record before use");
    }
  }
  return {version: 1, roofRevisionId: roof.id, status: "preliminary-unverified", rows, limitations};
}

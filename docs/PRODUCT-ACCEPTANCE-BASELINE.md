# Product acceptance baseline — 22 November 2026

This is a fixed reporting scope, not a completion percentage. Earlier 65%/70% estimates were not derived from acceptance criteria and are withdrawn. Count a row complete only when every linked requirement has implementation, passing verification, compatibility evidence and any required owner acceptance. Split rows only with a recorded scope change; never count PRs as completed product requirements.

| ID | Scope | Current acceptance status / evidence |
|---|---|---|
| A01 | Interactive aerial imagery and roof selection | Partial: local north-up WGS84 reference-image overlay implemented; persistent imagery provenance and full aerial workflow outstanding. |
| A02 | Geographic measurement and pitch/quantity integration | Partial: calibrated raster measurement/export exists (PR81/82); projected geographic measurement remains outstanding. |
| A03 | Geographic outline editing and revision history | Partial: import, edit, undo, export, save/reload/remove, restore implemented (PR87–103); physical-device acceptance outstanding. |
| A04 | Multi-roof survey and GPS-linked evidence | Partial: integrated tender browser coverage; complete field acceptance outstanding. |
| A05 | Estimating, materials and tender exports | Partial: PDF and XLSX implemented (PR85); full requirement-to-test audit outstanding. |
| A06 | Attendance and reconciled hours | Partial/owner-held: Issues5/18, drafts70/79; GPS exceptions and overlap policy decisions outstanding. Never count disputed hours as verified. |
| A07 | Construction, daily reports, materials and programme | Partial: Issue18; full acceptance reconciliation outstanding. |
| A08 | Document intelligence, source-linked RAMS/CPP | Partial: Issue4; human-authored review exists, AI remains disabled pending separate authorization. |
| A09 | Engineering, QA and handover | Partial: independent approvals must remain; complete acceptance reconciliation outstanding. |
| A10 | Security, project permissions and audit | Partial: automated coverage exists; consolidated security acceptance audit outstanding. |
| A11 | Backup, restore, retention and recovery | Partial: implementation exists; complete recovery/retention evidence audit outstanding. |
| A12 | Integration, V3.6 compatibility and mobile field acceptance | Partial: CI/browser regression exists; physical iPhone and owner acceptance outstanding. |

Open scope sources: Issues4,5,18,58 and owner-approved feature checklist. These rows establish stable reporting categories; they do not certify exhaustive requirement coverage. Next audit must attach each detailed acceptance criterion and test evidence before publishing an overall percentage. AI authorization and engineering/attendance owner decisions must remain visible separately from coding completion.

Current change: validated geographic vertex removal, minimum-three guard and undo regression. Build/browser results and GitHub CI belong in its PR; no field acceptance is implied.

Geographic editing follow-up: insert entered coordinates after the selected vertex, validate topology/duplicates before applying, cap at 500 vertices, and support undo. Browser coverage includes duplicate rejection, ordered insertion and undo on desktop/mobile. A03 remains partial pending broader acceptance; no percentage change is claimed.

Geographic redo follow-up: bounded redo history for undone edits, cleared on new edits, valid replacement import, clear or restore. Desktop/mobile regression covers redo of removal, repeat undo, and redo invalidation after insertion. A03 remains partial.

Geographic CSV export: ordered vertices, numeric longitude/latitude in degrees, EPSG:4326 and preliminary-unverified status. Local geometry tests and desktop/mobile actual-download checks pass. No projected quantities or overall completion percentage implied.

Direct GeoJSON paste/import: validates with the file-import parser, preserves geometry on invalid input, cancels pending reads, resets history on success, and clears successful pasted text. Desktop/mobile browser checks cover invalid and valid paste. A03 remains partial.

Preliminary geographic distances: spherical Haversine edge lengths and closing perimeter displayed in metres, recalculated from validated current vertices. No slope/elevation, area, estimate adoption or engineering approval implied. Local known-distance, latitude, reversal and invalid-geometry tests plus desktop/mobile browser checks pass. A02 remains partial; projected area and aerial imagery remain outstanding. Method reference: https://turfjs.org/docs/api/distance and https://turfjs.org/docs/api/constants/earthRadius .

Geographic distance record export: versioned JSON includes validated closed geometry, unrounded edge distances/perimeter, CRS, units, spherical method/radius and explicit limitations. Unit tests reconcile totals; desktop/mobile browser tests inspect the actual download. Does not constitute measured area, estimate adoption or independent approval.

Preliminary geographic footprint area: local validated WGS84 rings now show approximate horizontal square metres using a spherical boundary integral. Analytic rectangles at equatorial, UK, southern and high latitudes, orientation/start invariance, concavity and invalid geometry are tested. UI explicitly excludes pitch/openings/waste and quantity adoption. A02 remains partial: projected/ellipsoidal survey accuracy, slope integration and independent field verification remain outstanding. A01 imagery remains outstanding.

Combined geographic measurement record: separate versioned JSON export includes current validated closed geometry, unrounded horizontal footprint area, edge lengths and perimeter, CRS, explicit units, methods and Earth radius. Preliminary/unverified status and no estimate adoption travel with the record. Existing distance export remains compatible. Unit and desktop/mobile download tests reconcile values with edited geometry. A01/A02 remain partial; imagery, slope integration and independent acceptance are not delivered by this export.

Local projected outline preview: display uses spherical equirectangular longitude scaling at the boundary mid-latitude, fixing the previous equal-degree east/west distortion. North-up centring, latitude-dependent aspect ratio, longitude-translation invariance, finite viewport bounds and invalid topology are unit-tested; desktop/mobile browser tests inspect the rendered polygon ratio after editing. This changes presentation only, not stored WGS84 geometry, calculated quantities or exports. Aerial imagery, survey-grade accuracy and field acceptance remain outstanding.

Interactive vertex selection: numbered outline corners are keyboard-focusable buttons with selected state and enlarged hit targets. Click/tap or Enter/Space selects the coordinate editor and opens it; dropdown selection stays synchronized. Existing validation, undo/redo and save workflows remain in force. Desktop/mobile browser verification covers selection and keyboard opening. No aerial imagery or field acceptance implied.

Viewport fitting regression: Fit outline now changes only zoom/centre, preserving the selected vertex and unapplied coordinate text. Geometry replacement and validated edits still reset editor selection. Browser regression first reproduced the old selection reset, then verifies zoom/pan/fit preserve drafts and Space reopens the same corner without discarding typed values. Geometry remains unchanged until Apply.

Local georeferenced reference imagery: user-supplied PNG/JPEG with explicit north-up WGS84 rectangular source bounds can overlay behind the geographic outline. Bounds must contain the current roof and be local; image coordinates use the same projection/viewport as the outline. Files are browser-local, transient and excluded from saved revisions/exports. No imagery provider, paid API, automatic georeferencing or verified aerial survey is implied. Source rights/date/alignment require independent verification. Unit tests cover alignment/invalid bounds; desktop/mobile browser tests cover actual raster loading, bounds rejection and removal. A01 remains partial: persistent imagery provenance and full aerial workflow remain outstanding.

Reference-image provenance export: applied image records snapshot SHA-256, filename/type/size/dimensions, WGS84 bounds and optional user-entered source/capture-date/rights notes. Records are preliminary/unverified, contain no image data, and identify bytes rather than certifying authenticity. Invalid or unapplied field changes do not overwrite the applied snapshot; removal clears it. Desktop/mobile browser tests verify actual download hash against the synthetic source file, bounds/source snapshot consistency and removal. Server persistence and independent provenance verification remain outstanding.

Reference-image comparison: visibility toggle and keyboard-operable opacity slider allow inspection against the outline without removing or reloading imagery. These are transient display controls; bounds, source record and geographic geometry remain unchanged. Desktop/mobile browser tests verify opacity, hide/show preservation of the same image and outline, disabled slider while hidden and continued provenance export. Full aerial workflow and field acceptance remain partial.

Reference-image record restoration: reselect the original local raster and import its record to restore source bounds/details. SHA-256, MIME, size and decoded dimensions must match; schema, bounded metadata, capture date and current-roof containment are validated. Unknown properties are discarded and preliminary limitations regenerated. Invalid imports preserve the applied overlay; removal/geometry changes cancel pending imports. Unit and desktop/mobile tests cover successful restoration and mismatched-image rejection. No server persistence or approval is implied.

Image-record creation/restoration consistency: manual Apply now validates the complete candidate record with the restoration parser before changing the overlay or downloadable snapshot. Invalid source metadata cannot create an unrestorable export or replace a valid image. Unit tests cover normalized round trips and leap/date limits; browser regression rejects an unsupported capture year while retaining the previously applied record and image.

Applied imagery status: display the currently applied filename, source, capture date and WGS84 bounds separately from editable candidates. A live pending-change message distinguishes edits from the preview/export snapshot; restoration returns to matching state and removal clears the summary. Desktop/mobile tests verify draft source changes do not relabel the applied image or its export. No additional approval or persistence implied.

Reset pending imagery edits: an explicit reset restores the applied raster candidate and all source/bounds fields, clears validation errors and invalidates pending reads without changing the applied overlay or downloadable snapshot. Disabled when fields already match and no read is pending. Desktop/mobile tests cover invalid-bound/source reset and replacement-file candidate reset. Browser-local only; no project persistence implied.

Revisioned image provenance: source-record metadata can now be saved with a geographic roof revision, retained during subsequent revisions and explicitly removed without erasing history. Server validation bounds filenames/types/sizes/dimensions/hashes and strips unknown/image-data fields. Hashes remain asserted and unverified until the browser matches a reselected local raster. Saved records restore source bounds/details after reload; image pixels are not persisted. Backend tests cover authorization, cross-project/stale revision rejection, validation, retention and removal; desktop/mobile workflow covers save/reload/reselect/restore/remove. Image binary storage, full aerial workflow and field acceptance remain outstanding.

Saved source review: roof revisions expose stored image filename, dimensions, SHA-256, source/capture date, bounds and rights/alignment notes without loading image pixels. A separate saved-record download exports the exact stored snapshot; restoration still requires a matching local image. Desktop/mobile tests verify visible provenance and exact download equality after reload, while restoration remains disabled without a file. No independent source verification implied.

Whole-reference-image navigation: Fit reference image frames the entire applied raster with margin, reveals it if hidden, and permits zooming back out to that extent. Pan limits include both roof and image extents. Fit outline returns to the original roof view without changing coordinates or source records. Desktop/mobile tests assert complete raster containment, unchanged polygon, zoom round-trip and roof-fit restoration. No survey accuracy or field acceptance implied.

Reference-image removal navigation: when a valid image frame is removed or becomes unavailable, refit the roof before paint. This changes only zoom/centre and preserves the selected vertex and unapplied coordinate draft. The browser regression reproduced the stale image viewport before the fix and checks roof-fit restoration, unchanged geometry and retained drafts at desktop/mobile widths. Image pixels remain local and survey/field acceptance remains outstanding.

On-outline edge measurements: optional preliminary length labels identify each numbered edge at its projected midpoint, including the closing edge. Labels use the same spherical horizontal distances as the table, scale with zoom for readability and do not intercept vertex selection. Desktop/mobile browser coverage compares every label with the table and verifies toggling preserves geometry. Not slope-adjusted, approved survey data or adopted estimating quantities.

Spreadsheet measurement review: geographic measurements CSV exports each edge with both WGS84 endpoints, plus perimeter and footprint area, retaining numeric precision and explicit units/method/radius/preliminary limitations on every row. Uses the current validated boundary, including unsaved edits. Unit tests verify closure, coordinates, values, metadata and invalid-geometry rejection; desktop/mobile browser tests inspect actual downloaded CSV against the JSON measurement snapshot. No automatic estimate adoption or survey approval.

Geographic midpoint insertion: split the selected boundary edge, including the closing edge, using its coordinate midpoint. Uses applied coordinates rather than unapplied text, validates the result and enforces the 500-vertex limit. Existing undo/redo retains the change. Unit tests cover normal/closing edges, immutable source and invalid selection/limit rejection; desktop/mobile browser tests verify closing-edge insertion and undo/redo. Tracing aid only, not surveyed point acquisition or approved measurements.

Midpoint editing continuity: inserted midpoints now remain selected and the coordinate editor stays open with the new applied coordinates, allowing immediate adjustment or repeated insertion. Normal validated edits and undo/redo retain their existing reset behavior. Browser regression first reproduced the old vertex-1 reset, then checks selected SVG marker, current coordinate fields, repeated closing-edge insertion and undo/redo at desktop/mobile widths. No change to geometric calculation or approval status.

Saved imagery compatibility: when a working boundary no longer fits its saved image bounds, show an immediate source-record warning and disable restoration. Keep the saved snapshot downloadable for traceability; undo to a compatible boundary clears the warning and re-enables restoration when a local image is selected. Desktop/mobile browser tests cover mismatch, unchanged downloaded provenance and recovery. Bounds containment does not establish image accuracy or survey approval.

Applied imagery save validation: disable saving an applied source record when its bounds no longer contain the current roof and explain recovery through corrected source bounds or undo. Keep the snapshot available for review; undo to compatible geometry clears the warning and restores save availability. Browser regression reproduced the previously enabled invalid save and verifies guard/recovery at desktop/mobile widths. Server validation remains authoritative; no source or geometry is silently modified.

Coordinate draft recovery: vertex editor identifies unapplied coordinate text and offers an explicit reset to the current selected vertex. Reset clears validation errors without changing geometry, selected corner, editor visibility or undo history. Desktop/mobile browser tests cover blank invalid input, warning, recovery and unchanged polygon/history. Draft fields remain distinct from saved revisions and exported measurements.

Selected-corner navigation: Focus selected corner centres the projected viewport on the current vertex at at least 4× zoom, retaining a closer zoom if already selected. Preserves geometry, selected index and unapplied coordinate text; Fit outline returns to the full boundary. Desktop/mobile browser tests verify exact centring, zoom retention, draft preservation and unchanged polygon. Preview navigation only; not new survey evidence.

Selected-corner measurement context: coordinate editor shows the current incoming/outgoing edge numbers and preliminary horizontal lengths beside the selected corner. Shares the boundary-distance calculation; draft text does not alter values until validation/apply. Desktop/mobile browser tests compare against the full table, cover the closing edge, preserve measurements through invalid drafts and update edge identities after midpoint insertion. Not verified or slope-adjusted quantities.

Sequential boundary review: previous/next corner controls wrap around the closed boundary and keep the coordinate editor open, updating its fields, selected marker and adjoining measurements. Unapplied text disables stepping until applied or reset. Desktop/mobile browser tests cover both wrap directions, keyboard activation, selected marker/edge updates and draft guard recovery. Navigation does not validate field accuracy or approve measurements.

Measurement-record reopening: file/paste imports accept version-1 preliminary WGS84 geographic measurement JSON alongside GeoJSON. Import only validated boundary geometry; recalculate measurements and discard saved values/method claims. Unsupported versions/CRS/status/geometry and oversized input are rejected. Unit tests round-trip actual exported records and tampered metadata; desktop/mobile browser tests reopen geometry with false measurements and verify recalculation. Does not import approvals or adopt estimating quantities.
Coordinate-draft selection protection: dropdown and other map markers now follow the previous/next draft guard. Unapplied text prevents switching to another corner through mouse or keyboard; the current marker can still reopen its editor. Reset/apply restores selection availability. Desktop/mobile tests verify blocked pointer and keyboard transitions retain text and selection, then reset permits navigation. Explicit geometry edits/imports retain their existing behavior.

Replacement import recovery: successful file/paste boundary replacements retain the previous working boundary in the existing 20-step undo history and clear redo only when geometry changes. Identical imports preserve history and redo; invalid imports leave geometry/history unchanged. Desktop/mobile browser coverage checks file undo/redo, rejected and identical imports, pasted replacement recovery and redo invalidation. Initial imports and explicit clear/restore keep existing semantics. In-memory recovery only; save a revision for persistence. No change to approval or estimating quantities.

Preliminary edge bearings: boundary distance table now includes initial spherical bearing clockwise from true north for every directed edge, including closure. Values recompute from current validated geometry and normalize display to 0–359.9°. Unit tests cover cardinal/reversed/diagonal directions, closure, immutable inputs and invalid geometry; desktop/mobile browser checks verify the four-edge display. Not magnetic headings, field verification or approved estimating quantities; existing export formats remain unchanged.

Bearing export traceability: measurement JSON includes full-precision directed bearings with method and true-north degree units; measurement CSV appends bearing value/unit/method columns without moving existing columns. Summary rows have no bearing. Unit and desktop/mobile download tests reconcile JSON, CSV and displayed values, including closure. Imports continue to validate only geometry and recalculate measurements; exported directions confer no survey approval.

Large measurement-record recovery: reproduced a valid 500-corner export exceeding the old 100 KB import limit. Measurement record envelopes now allow 256 KB, with UTF-8 byte checks; plain GeoJSON and nested geometry retain the 100 KB limit and all boundaries retain the 500-corner cap. Unit tests round-trip a real 500-corner export and reject oversized/multibyte envelopes, oversized GeoJSON and excessive vertices. Desktop/mobile file import tests exercise a review envelope above 100 KB while ignoring its untrusted metadata. No data is sent to an external service.

Pending file import cancellation: explicit Cancel geographic import invalidates a pending read, restores save availability and retains current boundary, viewport and edit history. A cancelled read is ignored before parsing when it eventually completes; this does not claim to abort the browser's underlying file I/O. Desktop/mobile browser tests delay a different boundary, cancel, release its read and verify unchanged state, no error and no late replacement. Existing clear-during-read regression remains covered.

Standalone geographic SVG review: download current validated boundary as a north-up vector illustration with numbered corners, preliminary horizontal area/perimeter, explicit no-construction/no-measuring limitations and embedded WGS84 geometry metadata. No local imagery, external resources or approval claims are included. Unit tests validate geometry/metadata and invalid-input rejection; desktop/mobile browser tests parse the actual SVG download and compare it with current on-screen and JSON geometry. Illustration only, not a calibrated or approved survey.

SVG edge-label consistency: the boundary illustration export now follows Show preliminary edge lengths. Optional labels retain numbered direction and approximate metre values for every edge, including closure; turning labels off keeps the uncluttered illustration. Geometry metadata is unchanged. Unit tests check opt-in behavior and exact distance labels; desktop/mobile browser tests compare actual downloaded SVG labels with both the screen and measurement JSON. Labels are horizontal approximations, not approved dimensions.

Consistent pending-import export guard: GeoJSON and vertex CSV now wait alongside SVG and measurement exports while a replacement file is being read. This prevents exporting the previous boundary under an apparently pending replacement. The busy message explains both save and download availability. Browser regression first reproduced the enabled GeoJSON button, then checks all six boundary downloads are blocked during the read and restored after cancellation at desktop/mobile widths. Existing boundary/history and late-result cancellation behavior remain covered.

Direct geographic corner placement: opt-in move mode converts a click/tap through the SVG screen transform and inverse local projection to WGS84, then validates the complete edited boundary before applying. Invalid positions preserve geometry; cancel exits without edits; successful moves enter bounded undo history. Pending coordinate drafts, imports and saves block placement. Unit tests cover inverse projection in both hemispheres, finite/range rejection and immutable input; desktop/mobile-width browser tests cover invalid placement, cancellation, a real pointer move and undo. Preliminary manual tracing only, not verified surveying or estimate adoption.

Map-move editing continuity: after a validated pointer placement, retain the moved corner selection and open its coordinate editor with the applied WGS84 values. Exit placement mode and fit the updated outline; undo continues to restore the previous boundary. Browser regression first reproduced the corner-1 reset when moving corner 3, then verifies selection, highlighted marker, visible editor, updated coordinate fields and undo recovery at desktop/mobile widths. No change to validation or preliminary status.

Reliable map-move cancellation: Cancel remains available after a coordinate draft, import or save blocks placement. Cancelling preserves unapplied text and geometry; starting a new move remains blocked until the draft is applied/reset. Escape from a focused map corner also exits placement mode. Desktop/mobile browser regression first reproduced the disabled Cancel button, then verifies draft retention, reset recovery, keyboard cancellation and unchanged boundary before exercising placement/undo.

Direct map corner insertion: opt-in pointer placement inserts a validated WGS84 corner immediately after the selected vertex, including on the closing edge. Existing points remain unchanged; the new corner stays selected with its coordinate editor available. The 500-corner cap, pending-draft/import/save guards, cancellation and bounded undo/redo remain active. Desktop/mobile browser tests cover invalid insertion preserving geometry, a real pointer insertion after the last corner, original-point retention, selection and undo/redo. Manual preliminary tracing, not field verification.

Map-mode handoff after manual edits: successful coordinate-editor geometry changes now exit active map placement, including midpoint insertion that retains corner focus. Prevents a later map click from unexpectedly continuing an earlier pointer insertion/move. Browser regression first reproduced active insertion after a manual midpoint, then checks mode exit, ignored subsequent map clicks, unchanged geometry and undo recovery at desktop/mobile widths. Failed/no-op edits retain existing behavior.

Map marker accessibility: numbered corner controls now expose aria-disabled during pointer placement, matching their blocked keyboard selection. Desktop/mobile regression verifies Enter/Space preserve the selected corner and geometry during placement, then Escape restores enabled keyboard selection. Focus remains available for Escape cancellation.

Selected-edge inspection: Fit selected edge centers the selected corner and its following corner, including the closing edge, with padded zoom bounded to 1–8×. This is preview navigation only: coordinates, selection, measurements and edit history are unchanged. Desktop/mobile browser checks cover both ordinary and closing edges, endpoint visibility, midpoint centering, unchanged geometry/selection and Fit outline recovery.

Selected-edge identification: the map highlights the edge from the selected corner to the next corner and labels its endpoints, including the closing edge. The highlight and Fit selected edge share the same projected endpoints; the overlay does not intercept pointer edits. Browser coverage checks endpoint alignment on both desktop and mobile.

Measurement table navigation: selecting a row’s edge button updates the geographic map highlight and selected corner without changing measurements or geometry. Keyboard browser coverage selects both an ordinary and closing edge. Selection controls respect active placement and unapplied coordinate drafts.

Selected-edge readout: the map controls now show the selected edge’s preliminary horizontal length and initial true bearing, using the same values and rounding as the measurement table. Keyboard/browser coverage checks both ordinary and closing edges at desktop and mobile sizes.

Single-pitch preview: geographic footprint can be converted to an approximate gross surface for one assumed uniform pitch using horizontal area divided by cosine of pitch. It is explicitly preliminary and does not modify saved geometry, exports or estimating quantities. Unit and desktop/mobile browser coverage checks the conversion and rejects invalid pitch. Multi-plane, opening/waste and verified quantity integration remain outstanding.

Single-pitch preview accepts angles in degrees or percentage grade (rise divided by horizontal run × 100). Switching units clears the input so its previous value cannot be silently reinterpreted. Unit and desktop/mobile tests cover 100% grade equivalence to 45°, invalid grades and unit switching. The preview remains separate from saved geometry, exports and estimating quantities.

Pitch preview review record: separate versioned JSON captures the validated WGS84 boundary, assumed pitch unit/value, horizontal and gross areas, method and limitations under preliminary-unverified status. Export is blocked for invalid input or during geographic import. Desktop/mobile browser coverage inspects the downloaded record. Project persistence, standard measurement exports and estimating quantities are unchanged.

Pitch review round trip: reopen a version 1 preliminary WGS84 pitch preview record via geographic file or paste import. Only its validated boundary is used; pitch assumptions, recorded totals and extra approval fields are ignored. Unit coverage checks wrong schema/status/CRS and invalid boundary; desktop/mobile browser coverage pastes the downloaded record and confirms the pitch input is not populated.

Pitch preview accepts rise over 12 horizontal units (e.g. 6:12 is 50% grade). The download preserves the selected unit and entered rise. Unit and desktop/mobile browser checks cover conversion and unit switching; the result remains preliminary and separate from estimating.

Pitch assumptions reset when a different boundary is imported, a saved boundary is restored, or an edit is undone/redone. This prevents the previous roof’s pitch from silently producing a downloadable quantity for a different outline. Direct corner adjustments retain the assumption and recalculate the preview. Desktop/mobile browser checks cover replacement and undo.

Optional net roof surface preview subtracts the user-entered total roof-plane opening area from the gross single-pitch surface. Invalid deductions are rejected. No opening geometry, waste adjustment, export, estimate adoption or approval is implied. Desktop/mobile browser checks cover a valid deduction and a deduction above gross area.

Pitch review downloads now optionally preserve the entered roof-plane opening area and resulting net area alongside gross area. Invalid deductions block the download; reopening still imports only the outline. Unit and desktop/mobile download checks cover arithmetic, omission and invalid deductions. Estimates and saved project records are unchanged.

Optional waste allowance preview applies a 0–100% user input to pitched surface after entered roof-plane opening deductions. Invalid deductions or waste suppress the result. The preview does not represent product coverage, pack rounding, an approved takeoff, or an exported quantity. Desktop/mobile browser checks cover waste after deductions and out-of-range waste.

Pitch review downloads preserve optional waste percentage and adjusted area; the calculation uses the same post-deduction basis as the preview. Invalid waste blocks download. Desktop/mobile checks inspect the file and confirm invalid allowance handling. Import still restores only validated geometry.

Rectangular-opening calculator uses measured roof-plane length × width × whole count. Applying the result replaces the current opening deduction; invalid totals cannot be applied. Desktop/mobile tender checks exercise fractional-count rejection, correct calculation and updated net area. No estimating adoption or persisted opening geometry.

Rectangular openings can be added in groups with different dimensions. Add combines the group with the current deduction, rejects totals above the gross roof surface and clears the dimension inputs after applying. Replace remains available. Desktop/mobile tests cover accumulation, over-limit totals and duplicate-click protection.

Opening calculator corrections: Undo last calculated opening deduction restores the previous field after either Add or Replace. Manually editing the total clears undo, preventing it from overwriting that edit. Desktop/mobile tests cover undo after adding a group and invalidation after manual entry.

Opening-area calculator supports circular groups using roof-plane diameter and count. Shape changes discard previous dimensions; circular groups can be added to rectangular deductions and undone. Desktop/mobile checks verify the circle calculation and undo. No automatic opening detection or estimate adoption.

Opening calculator accepts metres or millimetres for roof-plane dimensions while keeping deductions in square metres. Switching units clears dimensions to avoid silently reinterpreting values. Desktop/mobile browser checks confirm a 2,000 mm diameter produces the same deduction as 2 m.

The opening calculator accepts elliptical roof-plane openings using both full axes and a whole count. The area can be added or used as a replacement under the existing gross-area limit. Desktop/mobile tests check millimetre dimensions, missing axes, combined deduction and undo.

Opening calculator can subtract a measured group from the current deduction to correct an overcount. It prevents negative deductions, clears dimensions after applying and supports undo. Desktop/mobile coverage checks over-subtraction, subtraction and undo.

Optional whole-pack preview uses user-entered effective coverage and the current net roof area including any waste allowance. Counts round up and reject invalid coverage. Desktop/mobile coverage verifies opening and waste adjustments, rounding and zero-coverage rejection. The result is indicative and stays out of downloads, estimates and orders.

Whole-pack preview now displays total pack coverage and extra coverage due to rounding, measured against roof area after entered openings and any waste allowance. Desktop/mobile browser checks verify both figures and suppress them for invalid coverage. No change to orders, estimates or downloads.

Whole-pack preview optionally accounts for usable packs already on hand with matching coverage. Additional packs are floored at zero; fractional or invalid stock counts suppress the result. Desktop/mobile checks cover stock deduction, surplus and fractional counts. This is an indicative preview and does not adjust inventory, estimates, orders or exports.

Roof pack preview optionally prices the additional packs after on-hand stock, using GBP pence and excluding VAT, delivery and labour. Desktop/mobile checks cover remaining stock, zero purchase and over-precise input. No quote, stock record, order or download is changed.

Product coverage changes clear pack stock and price assumptions to prevent carrying them to a different coverage. Equivalent numeric formatting preserves both inputs. Desktop/mobile checks confirm both behaviours and that stale cost/stock results disappear.

Separate preliminary pack review JSON captures the outline, pitch and area assumptions, coverage, stock and indicative whole-pack requirements with optional GBP pence pricing. Invalid input blocks the pack download. Existing pitch downloads are unchanged and re-import continues to restore geometry only. Desktop/mobile tests check the actual pack file and invalid-price guard.

Pack prices now parse directly into exact integer pence and reject values outside the safe integer range, rather than relying on binary decimal rounding. Copied prices with surrounding whitespace are accepted. Unit coverage includes the upper exact limit; the desktop/mobile download check reconciles price and total pence.

Whole-pack rounding verifies the division against actual pack coverage. Exact decimal multiples do not gain a spurious pack, a real remainder still rounds up, and a positive area cannot round to zero packs. The preview and its download use the same count.

Pack review supports an optional minimum supplier quantity. Stock still determines the underlying requirement; when additional packs are needed, the preview separately shows the supplier-adjusted quantity and cost. No purchase is required when stock covers the roof. Draft JSON preserves both calculations. Desktop/mobile checks cover minimum, no-purchase, and fractional-input rejection.

Pack preview can round a supplier-adjusted purchase to a whole order multiple, after applying the minimum. Existing stock covering the roof still produces zero to buy. The review download retains the multiple, resulting quantity and optional cost separately. Browser checks verify the combined calculation, invalid multiple and no-purchase case.

The geographic preview includes an approximate ground-scale bar derived from its local spherical projection. It adapts to zoom and fit without changing geometry, downloads or estimating quantities. Unit and desktop/mobile browser checks cover ground scale and zoom/fit behavior. The bar is not a survey calibration.

The north-up geographic map now has a true-north indicator anchored to the viewport. It stays the same visual size through zoom and does not intercept map clicks. Desktop/mobile tests check initial placement, zoom and fit recovery. The indicator is not a magnetic heading or survey calibration.

Survey span tool draws a temporary dashed line between the selected roof corner and a second corner. It reports the approximate straight-line horizontal distance, including diagonals, without altering boundary, pitch or exports. Browser checks cover drawing and clearing; unit coverage checks a known diagonal.

Fit measured span frames both endpoints of the temporary corner-to-corner measurement, reusing the edge-fit padding and zoom bounds. Desktop/mobile checks pan away, refit the span, verify both endpoints are visible and confirm clearing disables the control. Coordinates and exports are unchanged.

Temporary roof spans now show their initial bearing in degrees true, from the selected corner to the target corner. Edge and span bearings share the same calculation. Desktop/mobile browser coverage compares both for the same endpoints, and unit checks verify cardinal directions. No magnetic heading, export or geometry change.

A separate preliminary span review JSON records the validated boundary, ordered corner endpoints, horizontal distance and initial true bearing. Download is disabled without a span or during geographic import. Browser checks inspect the saved file and unit coverage verifies invalid selections. The download is not an approved survey or estimate input.

Span review JSON can be reopened through geographic file or paste import. The version, preliminary status, WGS84 metadata and boundary are validated; recorded span endpoints, lengths, bearings and approval claims never repopulate measurement controls. Unit and desktop/mobile browser checks cover the round trip and invalid records.

Standalone preliminary span SVG places the selected span on the validated roof outline, with its corner numbers, horizontal distance and initial true bearing. The standard outline SVG is unchanged. Unit and desktop/mobile browser checks inspect the annotated download and disabled state without a span. No image pixels or approved quantities are included.

Span target picking: map corner markers can select a span endpoint by click/tap or keyboard without moving the start corner or changing the outline. The start itself is excluded, Escape preserves the previous span, and entering boundary placement exits target picking. Desktop/mobile browser checks cover keyboard selection and cancellation.

Reverse measured span swaps its start and target, recalculating the true bearing in the opposite direction while preserving horizontal distance and geometry. It is unavailable while editing a coordinate draft, choosing a target, editing geometry on the map, importing or saving. Desktop/mobile checks verify reversal and recovery.

Survey footprint summary shows the approximate east–west and north–south dimensions of the north-aligned bounding box. The values use the same local spherical projection as the map scale. They are not roof edge lengths and do not affect saved geometry, review downloads or estimates. Unit coverage verifies latitude correction and orientation invariance.

The geographic map offers an optional north-aligned bounds overlay that illustrates the footprint extent measurements. The dashed box is computed from the projected outline, does not intercept clicks, and is not part of the roof polygon or exports. Desktop/mobile tests verify all four extrema, the toggle and unchanged geometry.

The geographic outline SVG now includes the dashed footprint bounds and labelled east–west/north–south dimensions when the map toggle is on. Default exports remain unchanged; the overlay and dimensions are preliminary. Unit and desktop/mobile browser checks inspect the exported markup.

Geographic measurement JSON now retains full-precision east–west and north–south extents of the current north-aligned footprint box, with its projection method and explicit limitations. Version 1 remains compatible; reopening uses validated geometry only and recalculates values. Unit and desktop/mobile download checks cover the export and its preliminary status.

The geographic measurement CSV appends preliminary east–west and north–south bounding-box measurements for spreadsheet review. Existing columns and rows keep their order. Unit and browser download checks reconcile dimensions with the JSON record and the edited map.

The geographic map can be focused directly for keyboard navigation: arrow keys pan, plus/minus zoom and Home fits the boundary. Corner buttons retain their existing keyboard behavior. Browser checks exercise the viewport with local imagery attached and verify the boundary is unchanged.

Drag the geographic map to pan a local reference image or outline without changing geometry. Pointer capture keeps the gesture active across the map boundary; corner selection and active edit/span modes retain their existing behavior. Browser coverage checks viewport movement and unchanged geometry.

Touch scrolling over the geographic map is available by default. The optional touch drag control enables finger panning and gives scrolling back to the page during corner editing or span selection. Mouse drag and keyboard navigation remain available; browser checks exercise the gesture policy and edit-mode transition.

Geographic measurement JSON links a displayed local raster to its separate source record through the SHA-256 fingerprint and applied WGS84 bounds. Hidden imagery is excluded, and no pixels or source notes are embedded. Version 1 reopening still imports validated boundary only. Unit and browser checks cover traceability and omission.

The geographic outline SVG preserves the displayed reference image fingerprint and applied bounds in metadata, with a short fingerprint printed below the illustration. The local raster itself is excluded, and hiding the image removes the reference from the export. Unit and browser tests reconcile the SVG metadata with measurement JSON.

The preliminary span JSON and annotated SVG now carry the same displayed local image fingerprint and applied WGS84 bounds as the complete measurement export. Hidden images and raster pixels are excluded. Reopening span JSON still restores validated geometry only. Unit and browser checks reconcile actual downloads.

Pitch preview JSON and the pitch snapshot in pack review now identify the displayed local reference image by fingerprint and applied WGS84 bounds. No imagery is embedded, and hiding the image omits the reference. Tests verify unchanged area calculations and geometry-only import.

The geographic roof importer accepts a GIS GeoJSON FeatureCollection containing exactly one polygon feature. Empty or multi-feature collections and custom coordinate systems are rejected. Existing geometry limits and boundary-only import apply. Unit and desktop/mobile file-upload checks cover the new input format.

GIS MultiPolygon files with exactly one polygon and no holes can now be imported as a single geographic roof outline. Multipart shapes remain rejected; export stays a canonical Polygon. Unit and desktop/mobile file-upload checks exercise this compatibility path.

GeoJSON roof outlines can include a finite elevation at every vertex. Import validates closure across all ordinates, discards the elevation, and validates the resulting horizontal polygon. Mixed dimensions and coincident horizontal vertices remain invalid. Unit and desktop/mobile upload checks cover horizontal compatibility.

Map corner moves and insertions support keyboard placement: focus the map in edit mode, pan the centre marker and press Enter. Placement uses the same boundary validation and undo history as pointer editing. Desktop/mobile Chromium checks insert a corner using the keyboard and undo it.

Keyboard map placement displays the current longitude and latitude and offers a tenth-size nudge with Shift plus an arrow key. The same validated inverse projection is used to place the corner. Browser coverage checks the readout moves with the marker before inserting and undoing a corner.

Map edit mode shows a temporary guide and approximate horizontal distance from the selected corner to the keyboard placement marker. This helps judge a move or insertion before applying it. The guide stays out of downloads and disappears on leaving edit mode; desktop/mobile browser checks exercise these viewport updates.

Map edit mode previews the two candidate edges meeting at the placement marker, with their approximate horizontal lengths. Moving a corner previews its neighbouring edges; inserting previews the two segments of the split edge, including closure. The preview does not validate or commit geometry. Desktop/mobile browser checks reconcile the preview with the applied lengths.

Aerial corner editing now warns before placement when the keyboard marker would make an invalid boundary, using the same checks as pointer and keyboard commits. Moving the marker to a valid point clears the warning. Browser coverage confirms duplicate-point warnings and recovery without changing the outline.

A valid aerial corner placement now previews the resulting horizontal footprint and its change from the current outline. Invalid candidates show no area, and current measurements remain untouched until placement. Browser checks compare the preview with the applied footprint.

A valid aerial corner placement now previews the complete horizontal perimeter and its change from the current outline. Invalid candidates show no perimeter; the preview remains separate from current measurements until the edit is applied. Browser checks compare the preview with the applied perimeter.

Corner removal now shows a validated footprint and perimeter before confirming. Cancel preserves the outline, and a confirmed removal remains undoable. Desktop/mobile browser checks compare the preview to the applied footprint and verify the three-corner minimum.

The removal review now compares the current and proposed roof outlines in the same map projection, highlighting the corner to remove. The diagram leaves boundary measurements and exports unchanged until confirmation. Browser checks verify that only the selected vertex is omitted from the proposed outline.

Unsaved aerial outlines now show a comparison with the saved roof revision: horizontal footprint, perimeter, and corner count with signed changes. The comparison disappears after restoring the saved geometry. Browser coverage reloads the saved revision, imports edited geometry, and checks the comparison and restore.

The saved-versus-working roof comparison now includes a same-scale overlay. Unchanged vertices coincide, while moved corners remain visible. Outlines beyond a common local extent retain the numeric comparison without an overlay. Unit and browser checks cover shared vertex alignment.

The aerial revision comparison can be downloaded as preliminary JSON with both validated WGS84 boundaries and unrounded footprint, perimeter and corner-count differences. It is a review snapshot; it does not save or approve the edit. Unit and browser checks cover closure, numeric changes and actual downloads.

Revision comparison JSON can be reopened as a working outline. Only the validated working geometry is imported; the saved project boundary and calculated differences are sourced from the current project, ignoring claims in the file. Unit and desktop/mobile browser checks cover file reopening and invalid inputs.

Local roof revision comparisons can be downloaded as a standalone SVG at the same scale as the on-screen overlay. The diagram labels footprint and perimeter changes and embeds the matching preliminary JSON metadata without image pixels. The SVG is unavailable if the outlines do not fit a common local extent.

Roof drawing and aerial tools load only when an editable roof is selected. The existing workflows stay usable while the editor loads, and a failed load is confined to the drawing panel. Browser coverage verifies the drawing bundle is absent before roof selection and is loaded when needed.

In aerial map edit mode, mouse movement previews the candidate edges and horizontal measurements at the pointer. Leaving the map or resuming keyboard navigation returns the preview to the keyboard marker. The boundary updates only on valid placement. Desktop/mobile-width Chromium checks compare a pointer preview with the committed footprint.

A touch tap during aerial outline editing now previews a move or insertion, with an explicit confirmation for a valid target. Scrolling stays available. Chromium touch input checks that tapping does not change the roof and that confirming applies an undoable insertion.

Touch placement measurements and actions are below the aerial map, so staging a point does not shift the map under the user’s finger. Discarding a staged point keeps the edit mode open and leaves the outline intact. Browser coverage checks map position, discard, retap and confirmation.

A staged touch corner can be inspected at higher zoom without changing its position or applying the edit. View controls preserve the candidate; changing the geometry, selected corner, or edit mode clears it. Browser coverage checks zoom, discard and confirmation.

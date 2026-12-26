# Independent synthetic measurement benchmark — A02 / A05

This is **calculation and export reconciliation**, not a surveyed-site accuracy
claim, commercial approval or technical certification. All vectors, rates and
document contents are fictional. There is no imagery, external service, paid
dependency or real project data in this benchmark.

## Reference method

The frozen reference inputs and outputs in
`tests/fixtures/measurement-benchmark.json` were independently generated and
rechecked against the local PROJ 9.6.0 geodesic C API. For each closed polygon:

- Call `geod_init` with spherical radius 6,371,008.8 m and flattening 0, and
  separately with the WGS84 ellipsoid (semi-major axis 6,378,137 m and inverse
  flattening 298.257223563).
- Call `geod_inverse` for each consecutive edge (including last to first) using
  latitude, longitude order; normalise initial azimuth to [0,360).
- Call `geod_polygonarea` with the separate latitude and longitude arrays to
  obtain signed geodesic area and perimeter; use absolute area.
- Separately integrate the spherical area enclosed by straight **longitude /
  latitude coordinate** edges at 65 decimal digits of precision (mpmath), since
  these edges differ from geodesics. In radians, the edge contribution is
  the change in longitude times mean sine of latitude; for equal latitudes the
  mean is sine(latitude), otherwise it is
  (cos(start latitude) − cos(end latitude)) / (end latitude − start latitude).
  Sum edge contributions, take the absolute value and multiply by radius squared.

No application function generated the reference values. The frozen reference
files are checked into the unit suite so neither PROJ nor Python is required
for normal app tests. Tolerance for comparison to the linear-coordinate area
is 0.0001 m²; to spherical geodesic area, 0.001 m² (including the differing edge
model). Spherical lengths use 0.00001 m and bearings 0.00001° modulo 360°.
These are repeatability tolerances for six small fictional outlines, not
accuracy specifications for site measurement.

The independent WGS84 ellipsoid figures deliberately expose mathematical
model differences rather than silently implying ellipsoidal survey accuracy.

| Fixture | Spherical linear area (m²) | Ellipsoidal geodesic area (m²) | App area relative to ellipsoid | App perimeter relative to ellipsoid |
| --- | ---: | ---: | ---: | ---: |
| UK mid-latitude rectangle | 229.386 | 230.261 | −0.380% | −0.178% |
| Equatorial rectangle | 370.930 | 369.272 | +0.449% | +0.176% |
| Southern rectangle | 307.515 | 307.426 | +0.029% | +0.003% |
| High-latitude rectangle | 126.865 | 127.805 | −0.735% | −0.354% |
| UK mid-latitude concave L | 458.772 | 460.521 | −0.380% | −0.204% |
| Oblique triangle | 139.202 | 139.045 | +0.113% | +0.144% |

The six-vector maximum observed divergence is 0.735% for area and 0.354%
for perimeter. Neither bounds real measurement accuracy (image calibration,
georeferencing, roof geometry, input vertices, pitch, and legal imagery rights
remain independently unverified).

## Cross-workflow reconciliation

The exact 3-4-5 triangle gives a 1.25 single-pitch multiplier using equivalent
9-in-12, 75% and 36.86989764584402° input; gross surface reduces by a fictional
12 m² roof-plane opening before adding 12.5% waste. A separate orthogonal
calibrated L-shape has 168 m² plan, 60 m perimeter and 210 m² sloping surface.

The estimate intentionally uses the **horizontal** preliminary footprint rather
than pitch, opening or adjusted-waste preview. Independent decimal references:

| Quantity or total | Reference |
| --- | ---: |
| Rounded horizontal base | 229.386 m² |
| Add 12.5% waste, round to 0.001 m² | 258.059 m² |
| Rate | £23.45/m² |
| Direct cost (round half-up to pennies) | £6,051.48 |
| 7% contingency | £423.60 |
| Cost with contingency | £6,475.08 |
| Net quotation at 17% margin | £7,801.30 |
| 20% VAT | £1,560.26 |
| Gross | £9,361.56 |

The test checks saved-revision provenance, ignores forged client quantity,
reads actual XLSX member cells, compares actual PDF text/printable boundaries,
excludes the preliminary option from lowest-price comparison, rejects attempted
approval, and preserves the existing entered roof area and historical estimate.
Geographic JSON and CSV are also checked against independent numeric references.

Run `node --test tests/measurement-benchmark.test.ts` for the three benchmark
tests. The full `npm run validate` additionally runs PDF inspection using the
existing Poppler checks. Do not distribute the generated fictional PDFs as
commercial quotations.

**Remaining gates:** independent measurement on an authorised physical fixture,
pitch/opening and imagery source approval by a qualified reviewer, physical
device acceptance, owner sign-off and production privacy/security all remain
open. The fixture demonstrates the current spherical preview and draft-only
estimating boundary, not automatic surveyed-quantity adoption.

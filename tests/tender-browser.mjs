import {createHash} from 'node:crypto';
import { createRequire } from "node:module";
import {
  mkdtempSync,
  rmSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
import { Store } from "../server/store.ts";
import { createApp } from "../server/index.ts";
const require = createRequire(import.meta.url),
  { chromium } = require("playwright"),
  folder = mkdtempSync(join(tmpdir(), "jr-tender-browser-")),
  store = new Store(join(folder, "db.sqlite"));
store.addUser("survey-author", "synthetic-test-password", "manager");
store.addUser("survey-reviewer", "synthetic-test-password", "manager");
const server = createApp(store, resolve("dist"));
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.JR_CHROMIUM_PATH || undefined,
    args: ["--no-sandbox", "--disable-gpu", "--no-zygote", "--single-process"],
  });
  const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      permissions: ["geolocation"],
      geolocation: { latitude: 51.88, longitude: -0.37, accuracy: 8 },
    }),
    page = await context.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const drawingRequests=[];
  page.on("request",request=>{
    if(/\/assets\/RoofPlanDrawing-[^/]+\.js$/.test(new URL(request.url()).pathname))drawingRequests.push(request.url());
  });

  mkdirSync("artifacts", { recursive: true });
  const date = new Date().toISOString().slice(0, 10),
    future = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const login = async (name) => {
    await page
      .getByRole("textbox", { name: "Username", exact: true })
      .fill(name);
    await page
      .getByLabel("Password", { exact: true })
      .fill("synthetic-test-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page
      .locator("header")
      .getByText(name + " · manager")
      .waitFor();
  };
  const section = (name) =>
    page.getByRole("heading", { name, exact: true }).locator("..");
  async function fill(scope, values) {
    for (const [label, value] of Object.entries(values))
      await scope.getByLabel(label, { exact: true }).fill(String(value));
  }
  async function choose(scope, label, value) {
    await scope
      .getByLabel(label, { exact: true })
      .selectOption({ label: value });
  }
  async function saved(kind) {
    await page
      .getByRole("status")
      .getByText("Saved " + kind + " revision.", { exact: false })
      .waitFor();
  }
  async function roof(name, area) {
    const form = section("Add a roof survey");
    await fill(form, {
      "Roof name / asset": name,
      "Measured roof area (m²)": area,
      "Roof pitch (degrees)": 5,
      "Primary structure / unknown": "Steel purlins - not verified",
      Surveyor: "Synthetic browser surveyor",
      "Access method and restrictions":
        "Visual observations from safe access platform",
      "Drainage observations": "Outlet needs closer inspection",
      "Survey observations":
        "Synthetic corrosion and failed repairs for testing only",
      "Access limitations and technical assumptions":
        "Visual inspection only. No core samples or structural capacity verified.",
    });
    await choose(form, "Roof covering", "Standing seam metal");
    await choose(form, "Condition", "Poor");
    await choose(form, "Reported leaks", "Unknown");
    await form
      .getByRole("button", { name: "Save roof survey", exact: true })
      .click();
    await saved("roof");
    await page
      .getByRole("button", { name: new RegExp(name + " · " + area) })
      .waitFor();
  }
  await page.goto(base);
  await login("survey-author");
  await page
    .getByRole("link", { name: "Project Register", exact: true })
    .click();
  await fill(page, {
    "Project name": "Synthetic survey-to-tender UI test",
    Client: "Test client",
    "Site address": "Synthetic facility - not a real inspection",
    "Roof area (m²)": 194,
    Sector: "Commercial",
    "Roof type": "Mixed",
  });
  await page
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  await page
    .locator("li")
    .getByText("Synthetic survey-to-tender UI test")
    .waitFor();
  await page
    .getByRole("link", { name: "Roof Survey Intelligence", exact: true })
    .click();
  assert.equal(drawingRequests.length,0);
  await roof("Main warehouse", 100);
  await roof("Annexe", 94);
  await page.getByRole("button", { name: /Main warehouse · 100/ }).click();
  // Exercise the real download and SVG screen transform at desktop and mobile sizes.
  const sketch = page.locator(".roof-plan-drawing");
  await sketch.getByText("Preview georeferenced roof outline", {exact:true}).click();
  assert.equal(drawingRequests.length,1);
  const geoInput=sketch.getByLabel("Roof GeoJSON file");
  const geoPreview=sketch.locator("details").filter({has:page.getByText("Preview georeferenced roof outline", {exact:true})});
  const validGeo=JSON.stringify({type:"Polygon",coordinates:[[[-0.4,51.8],[-0.399,51.8],[-0.399,51.801],[-0.4,51.8]]]});
  for(const width of [1440,390]) {
    await page.setViewportSize({width,height:1000});
    const quadGeo=JSON.stringify({type:"Polygon",coordinates:[[[-0.4,51.8],[-0.399,51.8],[-0.399,51.801],[-0.4,51.801],[-0.4,51.8]]]});
    const reviewImport={format:"jr-geographic-measurements",version:1,status:"preliminary-unverified",crs:"EPSG:4326",coordinateOrder:"longitude,latitude",geometry:JSON.parse(quadGeo),footprintAreaSquareMetres:999999,perimeterMetres:-1,edges:[],ignoredReviewNotes:"x".repeat(100000)};
    assert.ok(Buffer.byteLength(JSON.stringify(reviewImport))>100000);
    await geoInput.setInputFiles({name:"review.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(reviewImport))});

    await geoPreview.getByRole("status").waitFor();
    assert.equal(await geoPreview.locator("li").count(),4);
    assert.notEqual(Number(await geoPreview.getByRole("region",{name:"Preliminary geographic footprint area"}).locator("strong").textContent()),999999);
    assert.equal(await geoPreview.getByRole("region",{name:"Preliminary geographic distances"}).locator("tbody tr").count(),4);

    const bearingRows=geoPreview.getByRole("region",{name:"Preliminary geographic distances"}).locator("tbody tr");
    assert.deepEqual(await bearingRows.locator("td:nth-child(3)").allTextContents(),["90.0","0.0","270.0","180.0"]);
    await geoPreview.getByText(/Initial spherical bearings run clockwise from true north/).waitFor();
    const pitchPreview=geoPreview.getByRole("group",{name:"Optional single-pitch preview"});
    const pitchInput=pitchPreview.getByLabel("Assumed pitch (degrees)");
    await pitchInput.fill("60");
    const horizontal=Number(await geoPreview.getByRole("region",{name:"Preliminary geographic footprint area"}).locator("strong").first().textContent());
    const pitched=Number(await pitchPreview.locator("strong").textContent());
    assert.ok(Math.abs(pitched-2*horizontal)<0.02);
    const openings=pitchPreview.getByLabel("Total opening area measured on the roof surface (m²)");
    await pitchPreview.getByText("Calculate area for matching openings",{exact:true}).click();
    const useOpeningArea=pitchPreview.getByRole("button",{name:"Use calculated opening area"});
    await pitchPreview.getByLabel("Opening length along roof (m)").fill("2.5");
    await pitchPreview.getByLabel("Opening width along roof (m)").fill("2");
    const openingCount=pitchPreview.getByLabel("Number of matching openings");
    await openingCount.fill("1.5");
    assert.equal(await useOpeningArea.isDisabled(),true);
    await openingCount.fill("2");
    await useOpeningArea.click();
    assert.equal(await openings.inputValue(),"10");
    const addOpeningArea=pitchPreview.getByRole("button",{name:"Add calculated area to opening deduction"});
    const openingLength=pitchPreview.getByLabel("Opening length along roof (m)");
    const openingWidth=pitchPreview.getByLabel("Opening width along roof (m)");
    await openingLength.fill("1");
    await openingWidth.fill("1");
    await openingCount.fill("1");
    await openings.fill(String(pitched));
    assert.equal(await addOpeningArea.isDisabled(),true);
    await openings.fill("9");
    await addOpeningArea.click();
    assert.equal(await openings.inputValue(),"10");
    assert.equal(await openingLength.inputValue(),"");
    assert.equal(await addOpeningArea.isDisabled(),true);
    const undoOpening=pitchPreview.getByRole("button",{name:"Undo last calculated opening deduction"});
    await undoOpening.click();
    assert.equal(await openings.inputValue(),"9");
    assert.equal(await undoOpening.count(),0);
    await openingLength.fill("1");
    await openingWidth.fill("1");
    await addOpeningArea.click();
    assert.equal(await openings.inputValue(),"10");
    const openingShape=pitchPreview.getByLabel("Opening shape");
    await openingShape.selectOption("circle");
    const diameter=pitchPreview.getByLabel("Opening diameter along roof (m)");
    assert.equal(await diameter.inputValue(),"");
    await diameter.fill("2");
    const openingDimensionUnit=pitchPreview.getByLabel("Opening dimension unit");
    await openingDimensionUnit.selectOption("mm");
    const diameterMillimetres=pitchPreview.getByLabel("Opening diameter along roof (mm)");
    assert.equal(await diameterMillimetres.inputValue(),"");
    assert.equal(await addOpeningArea.isDisabled(),true);
    await diameterMillimetres.fill("2000");
    await addOpeningArea.click();
    assert.ok(Math.abs(Number(await openings.inputValue())-(10+Math.PI))<1e-9);
    await undoOpening.click();
    assert.equal(await openings.inputValue(),"10");
    await openingShape.selectOption("ellipse");
    const firstAxis=pitchPreview.getByLabel("First full axis along roof (mm)");
    const secondAxis=pitchPreview.getByLabel("Second full axis along roof (mm)");
    assert.equal(await firstAxis.inputValue(),"");
    await firstAxis.fill("4000");
    assert.equal(await addOpeningArea.isDisabled(),true);
    await secondAxis.fill("2000");
    await addOpeningArea.click();
    assert.ok(Math.abs(Number(await openings.inputValue())-(10+2*Math.PI))<1e-9);
    await undoOpening.click();
    assert.equal(await openings.inputValue(),"10");
    const subtractOpening=pitchPreview.getByRole("button",{name:"Subtract calculated area from opening deduction"});
    await firstAxis.fill("4000");
    await secondAxis.fill("4000");
    assert.equal(await subtractOpening.isDisabled(),true);
    await firstAxis.fill("2000");
    await secondAxis.fill("2000");
    await subtractOpening.click();
    assert.ok(Math.abs(Number(await openings.inputValue())-(10-Math.PI))<1e-9);
    assert.equal(await subtractOpening.isDisabled(),true);
    await undoOpening.click();
    assert.equal(await openings.inputValue(),"10");
    await openings.fill("11");
    assert.equal(await undoOpening.count(),0);
    await openings.fill("10");
    await pitchPreview.getByText("Calculate area for matching openings",{exact:true}).click();
    assert.equal(await pitchPreview.getByText(/Approximate net surface after openings:/).locator("strong").textContent(),(pitched-10).toFixed(2));
    const waste=pitchPreview.getByLabel("Optional waste allowance (%)");
    const areaWithWaste=pitchPreview.getByText(/Approximate area including waste:/);
    await waste.fill("10");
    assert.ok(Math.abs(Number(await areaWithWaste.locator("strong").textContent())-(pitched-10)*1.1)<0.02);
    const packsSummary=pitchPreview.getByText("Preview whole packs from product coverage",{exact:true});
    await packsSummary.click();
    const coverage=pitchPreview.getByLabel("Effective coverage per pack (m²)");
    await coverage.fill("10");
    assert.equal(await pitchPreview.getByText(/Indicative whole packs:/).locator("strong").textContent(),String(Math.ceil((pitched-10)*1.1/10)));
    const expectedPacks=Math.ceil((pitched-10)*1.1/10);
    assert.equal(await pitchPreview.getByText(/^Coverage from whole packs:/).locator("strong").textContent(),(expectedPacks*10).toFixed(2));
    const extraCoverage=pitchPreview.getByText(/^Extra coverage from pack rounding:/);
    assert.ok(Math.abs(Number(await extraCoverage.locator("strong").textContent())-(expectedPacks*10-(pitched-10)*1.1))<0.02);
    const stock=pitchPreview.getByLabel("Optional usable packs already on hand");
    const needed=pitchPreview.getByText(/^Indicative additional packs needed:/);
    await stock.fill("2");
    assert.equal(await needed.locator("strong").textContent(),String(expectedPacks-2));
    const price=pitchPreview.getByLabel("Optional pack price excluding VAT (£)");
    const packCost=pitchPreview.getByText(/^Indicative cost for additional packs:/);
    await price.fill(" 12.35 ");
    assert.equal(await packCost.locator("strong").textContent(),"£"+((expectedPacks-2)*12.35).toFixed(2));
    const packDownloadButton=pitchPreview.getByRole("button",{name:"Download preliminary pack review JSON"});
    const supplierMinimum=pitchPreview.getByLabel("Optional supplier minimum (packs)");
    await supplierMinimum.fill(String(expectedPacks+5));
    const packsWithMinimum=pitchPreview.getByText(/^Indicative packs to buy with supplier minimum:/);
    assert.equal(await packsWithMinimum.locator("strong").textContent(),String(expectedPacks+5));
    const [packDownload]=await Promise.all([page.waitForEvent("download"),packDownloadButton.click()]);
    assert.equal(packDownload.suggestedFilename(),"preliminary-roof-pack-review.json");
    const packReview=JSON.parse(readFileSync(await packDownload.path(),"utf8"));
    assert.equal(packReview.status,"preliminary-unverified");
    assert.equal(packReview.boundary.geometry.coordinates[0].length,5);
    assert.equal(packReview.packPreview.requiredAreaM2,packReview.areaIncludingWasteM2);
    assert.equal(packReview.packPreview.wholePacks,expectedPacks);
    assert.equal(packReview.packPreview.additionalPacks,expectedPacks-2);
    assert.equal(packReview.packPreview.additionalCostPenceExcludingVat,(expectedPacks-2)*1235);
    assert.equal(packReview.packPreview.packsToBuyWithMinimum,expectedPacks+5);
    assert.equal(packReview.packPreview.costWithMinimumPenceExcludingVat,(expectedPacks+5)*1235);
    const orderMultiple=pitchPreview.getByLabel("Optional supplier order multiple (packs)");
    await orderMultiple.fill("4");
    const packsInMultiples=pitchPreview.getByText(/^Indicative packs to buy in supplier multiples:/);
    const roundedPacks=Math.ceil((expectedPacks+5)/4)*4;
    assert.equal(await packsInMultiples.locator("strong").textContent(),String(roundedPacks));
    const [multipleDownload]=await Promise.all([page.waitForEvent("download"),packDownloadButton.click()]);
    const multipleReview=JSON.parse(readFileSync(await multipleDownload.path(),"utf8"));
    assert.equal(multipleReview.packPreview.supplierOrderMultiplePacks,4);
    assert.equal(multipleReview.packPreview.packsToBuyInSupplierMultiples,roundedPacks);
    assert.equal(multipleReview.packPreview.costInSupplierMultiplesPenceExcludingVat,roundedPacks*1235);


    await stock.fill(String(expectedPacks+1));
    assert.equal(await needed.locator("strong").textContent(),"0");
    assert.equal(await packCost.locator("strong").textContent(),"£0.00");
    assert.equal(await packsWithMinimum.locator("strong").textContent(),"0");
    assert.equal(await packsInMultiples.locator("strong").textContent(),"0");
    await orderMultiple.fill("1.5");
    assert.equal(await packDownloadButton.isDisabled(),true);
    await orderMultiple.fill("");

    await supplierMinimum.fill("1.5");
    assert.equal(await packDownloadButton.isDisabled(),true);
    await supplierMinimum.fill("");

    await price.fill("1.234");
    assert.equal(await packDownloadButton.isDisabled(),true);
    assert.equal(await packCost.count(),0);
    await price.fill("");
    await stock.fill("1.5");
    assert.equal(await needed.count(),0);
    assert.equal(await pitchPreview.getByRole("alert").count(),1);
    await stock.fill("2");
    await price.fill("12.35");
    await coverage.fill("10.0");
    assert.equal(await stock.inputValue(),"2");
    assert.equal(await price.inputValue(),"12.35");
    await coverage.fill("12");
    assert.equal(await stock.inputValue(),"");
    assert.equal(await price.inputValue(),"");
    assert.equal(await needed.count(),0);
    assert.equal(await packCost.count(),0);
    await coverage.fill("0");
    assert.equal(await extraCoverage.count(),0);
    assert.equal(await pitchPreview.getByRole("alert").count(),1);
    await coverage.fill("");
    await packsSummary.click();
    await waste.fill("101");
    assert.equal(await pitchPreview.getByRole("alert").count(),1);
    assert.equal(await areaWithWaste.count(),0);
    await waste.fill("");
    await openings.fill(String(pitched+10));
    assert.equal(await pitchPreview.getByRole("alert").count(),1);
    assert.equal(await pitchPreview.getByText(/Approximate net surface after openings:/).count(),0);
    await openings.fill("");

    await pitchInput.fill("90");
    assert.equal(await pitchPreview.getByRole("alert").count(),1);
    assert.equal(await pitchPreview.locator("strong").count(),0);
    const pitchUnit=pitchPreview.getByLabel("Pitch input unit");
    await pitchUnit.selectOption("percent");
    const grade=pitchPreview.getByLabel("Assumed grade (%)");
    assert.equal(await grade.inputValue(),"");
    await grade.fill("100");
    assert.ok(Math.abs(Number(await pitchPreview.locator("strong").textContent())-Math.SQRT2*horizontal)<0.02);
    const pitchDownloadButton=pitchPreview.getByRole("button",{name:"Download preliminary pitch preview JSON"});
    await openings.fill("10");
    await waste.fill("10");
    const [pitchDownload]=await Promise.all([page.waitForEvent("download"),pitchDownloadButton.click()]);
    assert.equal(pitchDownload.suggestedFilename(),"preliminary-geographic-pitch-preview.json");
    const pitchRecord=JSON.parse(readFileSync(await pitchDownload.path(),"utf8"));
    assert.equal(pitchRecord.status,"preliminary-unverified");
    assert.equal(pitchRecord.referenceImage,undefined);
    assert.equal(pitchRecord.openingSurfaceAreaM2,10);
    assert.equal(pitchRecord.netSurfaceAreaM2,pitchRecord.grossSurfaceAreaM2-10);
    assert.equal(pitchRecord.wasteAllowancePercent,10);
    assert.equal(pitchRecord.areaIncludingWasteM2,pitchRecord.netSurfaceAreaM2*1.1);
    await waste.fill("101");
    assert.equal(await pitchDownloadButton.isDisabled(),true);
    await waste.fill("");
    await openings.fill(String(pitchRecord.grossSurfaceAreaM2+1));
    assert.equal(await pitchDownloadButton.isDisabled(),true);
    await openings.fill("");
    assert.deepEqual(pitchRecord.assumedPitch,{unit:"percent",value:100});
    assert.ok(Math.abs(pitchRecord.grossSurfaceAreaM2-pitchRecord.horizontalAreaM2*Math.SQRT2)<1e-8);
    assert.equal(pitchRecord.boundary.geometry.coordinates[0].length,5);
    await grade.fill("-1");
    assert.equal(await pitchDownloadButton.isDisabled(),true);
    assert.equal(await pitchPreview.getByRole("alert").count(),1);
    await pitchUnit.selectOption("rise-per-12");
    const rise=pitchPreview.getByLabel("Rise per 12 units of horizontal run");
    assert.equal(await rise.inputValue(),"");
    await rise.fill("6");
    assert.ok(Math.abs(Number(await pitchPreview.locator("strong").textContent())-Math.hypot(1,0.5)*horizontal)<0.02);
    await pitchUnit.selectOption("degrees");
    assert.equal(await pitchInput.inputValue(),"");
    assert.equal(await pitchPreview.getByRole("alert").count(),0);
    const pitchBoundaryBefore=await geoPreview.locator("li").allTextContents();
    const pasteBoundary=geoPreview.getByText("Paste GeoJSON boundary",{exact:true});
    await pasteBoundary.click();
    await geoPreview.getByLabel("GeoJSON boundary text",{exact:true}).fill(JSON.stringify({...pitchRecord,assumedPitch:{unit:"degrees",value:45},grossSurfaceAreaM2:99999}));
    await geoPreview.getByRole("button",{name:"Import pasted geographic outline",exact:true}).click();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),pitchBoundaryBefore);
    assert.equal(await geoPreview.getByLabel("GeoJSON boundary text",{exact:true}).inputValue(),"");
    assert.equal(await pitchInput.inputValue(),"");
    await pitchInput.fill("60");
    const replacement=structuredClone(pitchRecord);
    replacement.boundary.geometry.coordinates[0]=replacement.boundary.geometry.coordinates[0].map(([lon,lat])=>[lon+0.001,lat]);
    await geoPreview.getByLabel("GeoJSON boundary text",{exact:true}).fill(JSON.stringify(replacement));
    await geoPreview.getByRole("button",{name:"Import pasted geographic outline",exact:true}).click();
    assert.notDeepEqual(await geoPreview.locator("li").allTextContents(),pitchBoundaryBefore);
    assert.equal(await pitchInput.inputValue(),"");
    assert.equal(await pitchDownloadButton.isDisabled(),true);
    await pitchInput.fill("45");
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),pitchBoundaryBefore);
    assert.equal(await pitchInput.inputValue(),"");
    await pasteBoundary.click();
    const moveMap=geoPreview.getByRole("group",{name:"Imported roof outline in longitude and latitude",exact:true});
    await moveMap.getByRole("button",{name:"Select geographic vertex 3",exact:true}).dispatchEvent("click");
    const moveOriginal=await geoPreview.locator("li").allTextContents();
    assert.match(await geoPreview.getByText(/^Approximate north-aligned footprint extents:/).textContent(),
      /[0-9.]+ m east–west × [0-9.]+ m north–south/);
    const boundsToggle=geoPreview.getByRole("checkbox",{name:"Show north-aligned footprint bounds"});
    const boundsOverlay=moveMap.locator('rect[aria-label="North-aligned footprint bounds"]');
    assert.equal(await boundsOverlay.count(),0);
    await boundsToggle.check();
    const bounds=await boundsOverlay.evaluate(rect=>{
      const corners=rect.ownerSVGElement.querySelector('polygon').getAttribute('points').split(' ').map(pair=>pair.split(',').map(Number));
      return {
        rectangle:['x','y','width','height'].map(key=>Number(rect.getAttribute(key))),
        extrema:[Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[1])),Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1]))],
      };
    });
    const [x,y,w,h]=bounds.rectangle;
    [x,y,x+w,y+h].forEach((value,i)=>assert.ok(Math.abs(value-bounds.extrema[i])<1e-9));
    const [boundsDownload]=await Promise.all([
      page.waitForEvent("download"),geoPreview.getByRole("button",{name:"Download geographic outline SVG",exact:true}).click(),
    ]);
    const boundsDrawing=readFileSync(await boundsDownload.path(),"utf8");
    assert.ok(boundsDrawing.includes('aria-label="North-aligned footprint bounds"'));
    assert.match(boundsDrawing,/Approximate bounds: [0-9.]+ m E–W × [0-9.]+ m N–S/);
    await boundsToggle.uncheck();
    assert.equal(await boundsOverlay.count(),0);
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    const spanSelect=geoPreview.getByLabel("Measure span to corner");
    const pickSpan=geoPreview.getByRole("button",{name:"Pick span target on map"});
    await pickSpan.click();
    const sameCorner=moveMap.getByRole("button",{name:"Use geographic vertex 3 as span target"});
    assert.equal(await sameCorner.isDisabled(),true);
    const targetCorner=moveMap.getByRole("button",{name:"Use geographic vertex 1 as span target"});
    await targetCorner.press("Enter");
    assert.equal(await spanSelect.inputValue(),"0");
    assert.equal(await moveMap.getByRole("button",{name:"Select geographic vertex 3",exact:true}).getAttribute("aria-pressed"),"true");
    await pickSpan.click();
    await targetCorner.press("Escape");
    assert.equal(await spanSelect.inputValue(),"0");
    assert.equal(await pickSpan.getAttribute("aria-pressed"),"false");
    const spanLine=moveMap.locator('line[aria-label="Preliminary corner span"]');
    assert.equal(await spanLine.count(),1);
    const fitSpan=geoPreview.getByRole("button",{name:"Fit measured span"});
    await geoPreview.getByRole("button",{name:"Pan outline east",exact:true}).click();
    await fitSpan.click();
    const [viewX,viewY,viewW,viewH]=(await moveMap.getAttribute("viewBox")).split(" ").map(Number);
    const [sx,sy,ex,ey]=await Promise.all(["x1","y1","x2","y2"].map(name=>spanLine.getAttribute(name))).then(values=>values.map(Number));
    assert.ok(Math.abs(viewX+viewW/2-(sx+ex)/2)<1e-9);
    assert.ok(Math.abs(viewY+viewH/2-(sy+ey)/2)<1e-9);
    for(const [x,y] of [[sx,sy],[ex,ey]])assert.ok(x>=viewX&&x<=viewX+viewW&&y>=viewY&&y<=viewY+viewH);

    const span=await geoPreview.getByText(/^Approximate straight-line span:/).locator("strong").textContent();
    assert.ok(Number.parseFloat(span)>0);
    const spanReadout=geoPreview.getByText(/^Approximate straight-line span:/);
    assert.match(await spanReadout.textContent(),/Span direction from corner 3 to 1: [0-9.]+° true/);
    const reverseSpan=geoPreview.getByRole("button",{name:"Reverse measured span"});
    await reverseSpan.click();
    assert.equal(await spanSelect.inputValue(),"2");
    assert.match(await spanReadout.textContent(),/Span direction from corner 1 to 3: [0-9.]+° true/);
    assert.equal(await spanReadout.locator("strong").textContent(),span);
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await reverseSpan.click();
    assert.equal(await spanSelect.inputValue(),"0");
    assert.match(await spanReadout.textContent(),/Span direction from corner 3 to 1: [0-9.]+° true/);
    const spanDownloadButton=geoPreview.getByRole("button",{name:"Download preliminary span review JSON"});
    const [spanDownload]=await Promise.all([page.waitForEvent("download"),spanDownloadButton.click()]);
    assert.equal(spanDownload.suggestedFilename(),"preliminary-roof-span-review.json");
    const spanReview=JSON.parse(readFileSync(await spanDownload.path(),"utf8"));
    assert.equal(spanReview.status,"preliminary-unverified");
    assert.equal(spanReview.from.corner,3);
    assert.equal(spanReview.to.corner,1);
    assert.deepEqual(spanReview.from.coordinate,moveOriginal[2].split(", ").map(Number));
    assert.deepEqual(spanReview.to.coordinate,moveOriginal[0].split(", ").map(Number));
    assert.equal(spanReview.horizontalDistanceMetres.toFixed(2),Number.parseFloat(span).toFixed(2));
    const spanSvgButton=geoPreview.getByRole("button",{name:"Download preliminary span SVG"});
    const [spanSvg]=await Promise.all([page.waitForEvent("download"),spanSvgButton.click()]);
    assert.equal(spanSvg.suggestedFilename(),"preliminary-roof-span.svg");
    const spanDrawing=readFileSync(await spanSvg.path(),"utf8");
    assert.ok(spanDrawing.includes('aria-label="Preliminary measured span"'));
    assert.ok(spanDrawing.includes("Preliminary span 3 → 1: ~"+spanReview.horizontalDistanceMetres.toFixed(2)+" m horizontal"));


    await spanSelect.selectOption("3");
    const selectedEdgeReadout=await geoPreview.getByText(/^Selected edge: 3 → 4/).textContent();
    const edgeBearing=selectedEdgeReadout.match(/Initial bearing: ([0-9.]+° true)/)[1];
    assert.ok((await spanReadout.textContent()).includes("Span direction from corner 3 to 4: "+edgeBearing));

    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await spanSelect.selectOption("");
    assert.equal(await spanLine.count(),0);
    assert.equal(await fitSpan.isDisabled(),true);
    assert.equal(await reverseSpan.isDisabled(),true);
    assert.equal(await spanDownloadButton.isDisabled(),true);
    assert.equal(await spanSvgButton.isDisabled(),true);
    await pasteBoundary.click();
    const pastedSpan=geoPreview.getByLabel("GeoJSON boundary text",{exact:true});
    await pastedSpan.fill(JSON.stringify({...spanReview,horizontalDistanceMetres:999999,initialBearingDegreesTrue:-1}));
    await geoPreview.getByRole("button",{name:"Import pasted geographic outline",exact:true}).click();
    assert.equal(await pastedSpan.inputValue(),"");
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    assert.equal(await spanLine.count(),0);
    await pasteBoundary.click();
    await geoPreview.getByRole("button",{name:"Fit outline",exact:true}).click();
    const scaleBar=moveMap.locator('g[aria-label^="Approximate map scale:"]');
    const initialScale=await scaleBar.getAttribute("aria-label");
    const northIndicator=moveMap.locator('g[aria-label="True north indicator"]');
    assert.equal(await northIndicator.textContent().then(value=>value.trim()),"N");
    const northBefore=await northIndicator.getAttribute("transform");
    assert.match(northBefore,/scale\(1\)$/);
    assert.match(initialScale,/Approximate map scale: [0-9.]+ m/);
    await geoPreview.getByRole("button",{name:"Zoom in outline",exact:true}).click();
    assert.notEqual(await scaleBar.getAttribute("aria-label"),initialScale);
    assert.ok((await northIndicator.getAttribute("transform")).endsWith("scale(0.5)"));
    assert.equal(await northIndicator.getAttribute("pointer-events"),"none");
    await geoPreview.getByRole("button",{name:"Fit outline",exact:true}).click();
    assert.equal(await scaleBar.getAttribute("aria-label"),initialScale);
    assert.equal(await northIndicator.getAttribute("transform"),northBefore);
    for(const corner of [3,2]){
      const edgeButton=geoPreview.getByRole("button",{name:`Select roof edge ${corner+1} to ${(corner+1)%4+1}`,exact:true});
      await edgeButton.press("Enter");
      assert.equal(await edgeButton.getAttribute("aria-pressed"),"true");
      const [edgeLabel,length,bearing]=await edgeButton.locator("xpath=ancestor::tr").getByRole("cell").allTextContents();
      assert.equal(await geoPreview.getByText(/^Selected edge:/).textContent(),
        `Selected edge: ${edgeLabel}. Approximate horizontal length: ${length} m. Initial bearing: ${bearing}° true.`);
      const edgeBefore=await geoPreview.locator("li").allTextContents();
      await geoPreview.getByRole("button",{name:"Fit selected edge",exact:true}).click();
      const edgeView=await moveMap.evaluate((svg,index)=>{
        const vertices=svg.querySelector('polygon').getAttribute('points').split(' ').map(pair=>pair.split(',').map(Number));
        const [x,y,w,h]=svg.getAttribute('viewBox').split(' ').map(Number);
        const a=vertices[index],b=vertices[(index+1)%vertices.length];
        const highlight=svg.querySelector('line[aria-label]');
        return {highlight:['x1','y1','x2','y2'].map(key=>Number(highlight.getAttribute(key))),ends:[...a,...b],center:[x+w/2,y+h/2],expected:[(a[0]+b[0])/2,(a[1]+b[1])/2],visible:[a,b].every(p=>p[0]>=x&&p[0]<=x+w&&p[1]>=y&&p[1]<=y+h)};
      },corner);
      assert.deepEqual(edgeView.highlight,edgeView.ends);
      assert.equal(edgeView.visible,true);
      edgeView.center.forEach((value,i)=>assert.ok(Math.abs(value-edgeView.expected[i])<1e-9));
      assert.deepEqual(await geoPreview.locator("li").allTextContents(),edgeBefore);
      assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),String(corner));
    }
    await geoPreview.getByRole("button",{name:"Fit outline",exact:true}).click();
    assert.equal(await moveMap.getAttribute("viewBox"),"0 0 300 300");
    await moveMap.getByRole("button",{name:"Select geographic vertex 3",exact:true}).dispatchEvent("click");
    await geoPreview.getByRole("button",{name:"Move selected corner on map",exact:true}).click();
    const blockedCorner=moveMap.getByRole("button",{name:"Select geographic vertex 1",exact:true});
    assert.equal(await blockedCorner.getAttribute("aria-disabled"),"true");
    await blockedCorner.press("Enter");
    await blockedCorner.press("Space");
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    const draftBeforeMove=await geoPreview.getByLabel("Vertex longitude",{exact:true}).inputValue();
    await geoPreview.getByLabel("Vertex longitude",{exact:true}).fill("-0.3989");
    const otherEdge=geoPreview.getByRole("button",{name:"Select roof edge 4 to 1",exact:true});
    assert.equal(await otherEdge.isDisabled(),true);
    assert.equal(await geoPreview.getByRole("button",{name:"Cancel map edit",exact:true}).isDisabled(),false);
    await geoPreview.getByRole("button",{name:"Cancel map edit",exact:true}).click();
    assert.equal(await geoPreview.getByLabel("Vertex longitude",{exact:true}).inputValue(),"-0.3989");
    assert.equal(await otherEdge.isDisabled(),true);
    assert.equal(await geoPreview.getByRole("button",{name:"Move selected corner on map",exact:true}).isDisabled(),true);
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await geoPreview.getByRole("button",{name:"Reset coordinate fields",exact:true}).click();
    assert.equal(await geoPreview.getByLabel("Vertex longitude",{exact:true}).inputValue(),draftBeforeMove);
    await geoPreview.getByRole("button",{name:"Move selected corner on map",exact:true}).click();
    await moveMap.getByRole("button",{name:"Select geographic vertex 3",exact:true}).press("Escape");
    assert.equal(await blockedCorner.getAttribute("aria-disabled"),"false");
    await blockedCorner.press("Enter");
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"0");
    await moveMap.getByRole("button",{name:"Select geographic vertex 3",exact:true}).press("Space");
    assert.equal(await geoPreview.getByRole("button",{name:"Move selected corner on map",exact:true}).getAttribute("aria-pressed"),"false");
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await geoPreview.getByRole("button",{name:"Move selected corner on map",exact:true}).click();
    await moveMap.dispatchEvent('click',{clientX:1e12,clientY:1e12});
    await geoPreview.getByRole("alert").waitFor();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await geoPreview.getByRole("button",{name:"Cancel map edit",exact:true}).click();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await geoPreview.getByRole("button",{name:"Move selected corner on map",exact:true}).click();
    await moveMap.scrollIntoViewIfNeeded();
    const moveTarget=await moveMap.evaluate(svg=>{
      const [x,y]=svg.querySelector('polygon').getAttribute('points').split(' ')[2].split(',').map(Number);
      const p=svg.createSVGPoint();p.x=x-5;p.y=y+5;const client=p.matrixTransform(svg.getScreenCTM());return {x:client.x,y:client.y};
    });
    await page.mouse.move(moveTarget.x,moveTarget.y);
    await moveMap.locator('[aria-label="Pointer placement marker"]').waitFor();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    const hoverArea=await geoPreview.getByText(/^Approximate footprint after placement:/).locator("strong").textContent();
    await page.mouse.click(moveTarget.x,moveTarget.y);
    assert.equal(await geoPreview.getByRole("region",{name:"Preliminary geographic footprint area"}).locator("strong").first().textContent(),hoverArea);
    assert.equal(await moveMap.locator('[aria-label="Pointer placement marker"]').count(),0);

    assert.notDeepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    assert.equal(await geoPreview.locator("li").count(),4);
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.equal(await moveMap.getByRole("button",{name:"Select geographic vertex 3",exact:true}).getAttribute("aria-pressed"),"true");
    const movedCoordinates=(await geoPreview.locator("li").nth(2).textContent()).split(', ').map(Number);
    assert.deepEqual([Number(await geoPreview.getByLabel("Vertex longitude",{exact:true}).inputValue()),Number(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue())],movedCoordinates);
    assert.equal(await geoPreview.locator('details').filter({has:page.getByText("Edit geographic vertex",{exact:true})}).evaluate(el=>el.open),true);
    assert.equal(await geoPreview.getByRole("button",{name:"Move selected corner on map",exact:true}).getAttribute('aria-pressed'),'false');
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await moveMap.getByRole("button",{name:"Select geographic vertex 4",exact:true}).dispatchEvent("click");
    await geoPreview.getByRole("button",{name:"Insert corner on map after selected",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Insert midpoint after selected",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),5);
    assert.equal(await geoPreview.getByRole("button",{name:"Cancel map edit",exact:true}).count(),0);
    const manualMidpointPoints=await geoPreview.locator("li").allTextContents();
    await moveMap.dispatchEvent('click',{clientX:1e12,clientY:1e12});
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),manualMidpointPoints);
    assert.equal(await geoPreview.getByRole("alert").count(),0);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await moveMap.getByRole("button",{name:"Select geographic vertex 4",exact:true}).dispatchEvent("click");
    await geoPreview.getByRole("button",{name:"Insert corner on map after selected",exact:true}).click();
    const reticle=moveMap.locator('[aria-label="Keyboard placement centre"]');
    assert.equal(await reticle.count(),1);
    await moveMap.press("ArrowLeft");
    assert.equal(await reticle.getAttribute("transform"),"translate(120,150) scale(1)");
    const placement=geoPreview.getByText(/^Placement longitude, latitude:/);
    const originalPlacement=await placement.textContent();
    const placementDistance=geoPreview.getByText(/^Approximate horizontal distance from corner 4 to placement marker:/);
    const distanceBeforeNudge=Number((await placementDistance.locator("strong").textContent()).split(" ")[0]);
    assert.ok(distanceBeforeNudge>0);
    const guide=moveMap.locator('[aria-label="Placement distance guide"]');
    assert.equal(await guide.getAttribute("x2"),"120");

    await moveMap.press("Shift+ArrowLeft");
    assert.equal(await reticle.getAttribute("transform"),"translate(117,150) scale(1)");
    assert.notEqual(await placement.textContent(),originalPlacement);
    assert.notEqual(Number((await placementDistance.locator("strong").textContent()).split(" ")[0]),distanceBeforeNudge);
    assert.equal(await guide.getAttribute("x2"),"117");
    const candidateEdges=moveMap.locator('[aria-label="Candidate roof edges"]');
    assert.equal((await candidateEdges.getAttribute("points")).split(" ")[1],"117,150");
    const candidateReadout=geoPreview.getByText(/^Approximate candidate edges: corner 4 to marker/);
    // Inserting at the selected vertex duplicates a boundary point.
    await geoPreview.getByRole("button",{name:"Focus selected corner",exact:true}).click();
    const placementWarning=geoPreview.getByText(/^Cannot place at the marker:/);
    await placementWarning.waitFor();
    const placementArea=geoPreview.getByText(/^Approximate footprint after placement:/);
    assert.equal(await placementArea.count(),0);
    const placementPerimeter=geoPreview.getByText(/^Approximate perimeter after placement:/);
    assert.equal(await placementPerimeter.count(),0);

    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await moveMap.press("Home");
    await moveMap.press("ArrowLeft");
    await moveMap.press("Shift+ArrowLeft");
    assert.equal(await placementWarning.count(),0);
    const candidateLengths=(await candidateReadout.locator("strong").allTextContents()).map(value=>value.replace(" m",""));
    assert.equal(candidateLengths.length,2);
    const previewArea=await placementArea.locator("strong").textContent();
    const currentArea=geoPreview.getByRole("region",{name:"Preliminary geographic footprint area"}).locator("strong").first();
    assert.notEqual(await currentArea.textContent(),previewArea);
    const previewPerimeter=await placementPerimeter.locator("strong").textContent();
    const currentPerimeter=geoPreview.getByText(/^Approximate perimeter:/);
    assert.notEqual(await currentPerimeter.textContent(),`Approximate perimeter: ${previewPerimeter} m`);




    await moveMap.press("Enter");
    assert.equal(await geoPreview.locator("li").count(),5);
    assert.equal(await reticle.count(),0);
    assert.equal(await guide.count(),0);
    assert.equal(await candidateEdges.count(),0);
    assert.equal(await placementArea.count(),0);
    assert.equal(await currentArea.textContent(),previewArea);
    assert.equal(await placementPerimeter.count(),0);
    assert.equal(await currentPerimeter.textContent(),`Approximate perimeter: ${previewPerimeter} m`);

    const appliedEdgeRows=geoPreview.getByRole("region",{name:"Preliminary geographic distances"}).locator("tbody tr");
    assert.deepEqual(await appliedEdgeRows.locator("td:nth-child(2)").allTextContents().then(values=>values.slice(-2)),candidateLengths);

    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await moveMap.getByRole("button",{name:"Select geographic vertex 4",exact:true}).dispatchEvent("click");
    await geoPreview.getByRole("button",{name:"Insert corner on map after selected",exact:true}).click();
    await moveMap.dispatchEvent('click',{clientX:1e12,clientY:1e12});
    await geoPreview.getByRole("alert").waitFor();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await moveMap.scrollIntoViewIfNeeded();
    const insertTarget=()=>moveMap.evaluate(svg=>{
      const vertices=svg.querySelector('polygon').getAttribute('points').split(' ').map(v=>v.split(',').map(Number));
      const p=svg.createSVGPoint();p.x=(vertices[3][0]+vertices[0][0])/2-5;p.y=(vertices[3][1]+vertices[0][1])/2;const client=p.matrixTransform(svg.getScreenCTM());return {x:client.x,y:client.y};
    });
    const touchSession=await context.newCDPSession(page);
    try{
      const tapTarget=async()=>{
        await moveMap.scrollIntoViewIfNeeded();
        await touchSession.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[await insertTarget()]});
        await touchSession.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      };
      const mapDocumentTop=()=>moveMap.evaluate(svg=>svg.getBoundingClientRect().top+window.scrollY);
      const initialTop=await mapDocumentTop();
      await tapTarget();
      const confirmTouch=geoPreview.getByRole("button",{name:"Confirm touch placement",exact:true});
      await confirmTouch.waitFor();
      assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
      assert.equal(await moveMap.locator('[aria-label="Touch placement marker"]').count(),1);
      assert.equal(await mapDocumentTop(),initialTop);
      const touchMarker=moveMap.locator('[aria-label="Touch placement marker"]');
      const stagedTransform=await touchMarker.getAttribute("transform");
      await geoPreview.getByRole("button",{name:"Zoom to touch preview",exact:true}).click();
      const focusedTransform=await touchMarker.getAttribute("transform");
      assert.equal(focusedTransform.split(" scale")[0],stagedTransform.split(" scale")[0]);
      assert.equal(focusedTransform.split(" scale")[1],"(0.25)");
      assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);

      await geoPreview.getByRole("button",{name:"Discard touch preview",exact:true}).click();
      assert.equal(await confirmTouch.count(),0);
      assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
      assert.equal(await geoPreview.getByRole("button",{name:"Cancel map edit",exact:true}).count(),1);
      await geoPreview.getByRole("button",{name:"Fit outline",exact:true}).click();
      await tapTarget();
      await confirmTouch.click();
      assert.equal(await confirmTouch.count(),0);
    }finally{await touchSession.detach();}

    assert.equal(await geoPreview.locator("li").count(),5);
    assert.deepEqual((await geoPreview.locator("li").allTextContents()).slice(0,4),moveOriginal);
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"4");
    assert.equal(await moveMap.getByRole("button",{name:"Select geographic vertex 5",exact:true}).getAttribute("aria-pressed"),"true");
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),moveOriginal);
    await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),5);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    await geoPreview.getByText("Edit geographic vertex",{exact:true}).click();
    await geoPreview.getByLabel("Geographic vertex",{exact:true}).selectOption("1");
    const previewRemoval=geoPreview.getByRole("button",{name:"Preview geographic vertex removal",exact:true});
    await previewRemoval.click();
    const removalPanel=geoPreview.getByRole("region",{name:"Preview vertex removal"});
    const removalDrawing=removalPanel.getByRole("img",{name:"Roof comparison before removing corner 2"});
    const currentDrawingPoints=await moveMap.locator("polygon").getAttribute("points");
    assert.equal(await removalDrawing.locator('[aria-label="Current roof outline"]').getAttribute("points"),currentDrawingPoints);
    assert.deepEqual((await removalDrawing.locator('[aria-label="Outline after removal"]').getAttribute("points")).split(" "),currentDrawingPoints.split(" ").filter((_,i)=>i!==1));
    assert.equal(await removalDrawing.locator('[aria-label="Corner to remove"]').count(),1);

    assert.equal(await geoPreview.locator("li").count(),4);
    await removalPanel.getByRole("button",{name:"Cancel vertex removal",exact:true}).click();
    assert.equal(await removalPanel.count(),0);
    await previewRemoval.click();
    const removalArea=await removalPanel.locator("strong").first().textContent();
    await geoPreview.getByRole("button",{name:"Remove geographic vertex",exact:true}).click();
    assert.equal(await geoPreview.getByRole("region",{name:"Preliminary geographic footprint area"}).locator("strong").first().textContent(),removalArea);
    assert.equal(await geoPreview.locator("li").count(),3);
    await geoPreview.getByText("Edit geographic vertex",{exact:true}).click();
    assert.equal(await previewRemoval.isDisabled(),true);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),4);
    await geoPreview.getByText("Edit geographic vertex",{exact:true}).click();
    await geoPreview.getByRole("button",{name:"Apply geographic vertex",exact:true}).click();
    assert.equal(await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).isDisabled(),false);
    await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),3);
    assert.equal(await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).isDisabled(),true);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),4);

    await geoPreview.getByText("Edit geographic vertex",{exact:true}).click();
    await geoPreview.getByRole("button",{name:"Insert geographic vertex after selected",exact:true}).click();
    await geoPreview.getByRole("alert").waitFor();
    assert.equal(await geoPreview.locator("li").count(),4);
    await geoPreview.getByLabel("Vertex longitude",{exact:true}).fill("-0.3995");
    await geoPreview.getByLabel("Vertex latitude",{exact:true}).fill("51.7999");
    await geoPreview.getByRole("button",{name:"Insert geographic vertex after selected",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),5);
    assert.equal(await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).isDisabled(),true);
    assert.equal(await geoPreview.locator("li").nth(1).textContent(),"-0.3995, 51.7999");
    const insertedDownloadPending=page.waitForEvent("download");
    await geoPreview.getByRole("button",{name:"Download validated GeoJSON outline"}).click();
    const insertedDownload=await insertedDownloadPending;
    const insertedGeometry=JSON.parse(readFileSync(await insertedDownload.path(),"utf8")).geometry;
    assert.equal(insertedGeometry.coordinates[0].length,6);
    assert.deepEqual(insertedGeometry.coordinates[0][1],[-0.3995,51.7999]);

    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),4);

    await geoInput.setInputFiles({name:"inserted.geojson",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(insertedGeometry))});
    await geoPreview.getByText("5 geographic boundary points loaded. Longitude, latitude in degrees; not metres.",{exact:true}).waitFor();
    await geoPreview.getByRole("button",{name:"Save geographic roof revision",exact:true}).click();
    await saved("roof");
    await page.reload();
    await sketch.getByText("Preview georeferenced roof outline",{exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),5);
    assert.equal(await geoPreview.locator("li").nth(1).textContent(),"-0.3995, 51.7999");
    const roofCollection={type:"FeatureCollection",features:[{type:"Feature",geometry:JSON.parse(validGeo),properties:{area:999999,approved:true}}]};
    await geoInput.setInputFiles({name:"roof-collection.geojson",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(roofCollection))});
    await geoPreview.getByText("3 geographic boundary points loaded. Longitude, latitude in degrees; not metres.",{exact:true}).waitFor();
    assert.equal(await geoPreview.locator("li").count(),3);
    const diagram=geoPreview.getByRole("group",{name:"Imported roof outline in longitude and latitude"});
    await geoPreview.getByRole("button",{name:"Select geographic vertex 3",exact:true}).click();
    const cornerEdges=geoPreview.getByRole("region",{name:"Selected corner edge measurements",exact:true});
    const cornerRows=cornerEdges.locator("tbody tr");
    assert.equal(await cornerRows.count(),2);
    assert.deepEqual(await cornerRows.nth(0).locator("td").allTextContents(),["Incoming","2 → 3",await geoPreview.getByRole("region",{name:"Preliminary geographic distances",exact:true}).locator("tbody tr").nth(1).locator("td").nth(1).textContent()]);
    assert.equal(await cornerRows.nth(1).locator("td").nth(1).textContent(),"3 → 1");
    await geoPreview.getByRole("button",{name:"Next geographic corner",exact:true}).click();
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"0");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue(),"51.8");
    assert.equal(await geoPreview.getByRole("button",{name:"Select geographic vertex 1",exact:true}).getAttribute("aria-pressed"),"true");
    assert.deepEqual(await cornerRows.locator("td:nth-child(2)").allTextContents(),["1 → 2","3 → 1"]);
    await geoPreview.getByRole("button",{name:"Previous geographic corner",exact:true}).focus();
    await page.keyboard.press("Enter");
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).isVisible(),true);
    const originalCornerMeasurements=await cornerRows.allTextContents();
    const originalVertexOutline=await diagram.locator("polygon").getAttribute("points");
    const originalUndoState=await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).isDisabled();
    assert.equal(await geoPreview.getByRole("button",{name:"Reset coordinate fields",exact:true}).isDisabled(),true);
    await geoPreview.getByLabel("Vertex latitude",{exact:true}).fill("");
    assert.equal(await geoPreview.getByRole("button",{name:"Previous geographic corner",exact:true}).isDisabled(),true);
    assert.equal(await geoPreview.getByRole("button",{name:"Next geographic corner",exact:true}).isDisabled(),true);

    await geoPreview.getByRole("button",{name:"Apply geographic vertex",exact:true}).click();
    await geoPreview.getByText("Enter both longitude and latitude.",{exact:true}).waitFor();
    assert.deepEqual(await cornerRows.allTextContents(),originalCornerMeasurements);
    await geoPreview.getByText("Unapplied coordinate edits — the boundary and exports still use the current vertex.",{exact:true}).waitFor();
    await geoPreview.getByRole("button",{name:"Reset coordinate fields",exact:true}).click();
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue(),"51.801");
    assert.equal(await geoPreview.getByRole("button",{name:"Previous geographic corner",exact:true}).isDisabled(),false);
    assert.equal(await geoPreview.getByRole("button",{name:"Next geographic corner",exact:true}).isDisabled(),false);

    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).isVisible(),true);
    assert.equal(await geoPreview.getByText("Enter both longitude and latitude.",{exact:true}).count(),0);
    assert.equal(await diagram.locator("polygon").getAttribute("points"),originalVertexOutline);
    assert.equal(await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).isDisabled(),originalUndoState);
    assert.equal(await geoPreview.getByRole("button",{name:"Reset coordinate fields",exact:true}).isDisabled(),true);
    await geoPreview.getByLabel("Vertex latitude",{exact:true}).fill("51.9");
    await geoPreview.getByRole("button",{name:"Pan outline west",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Focus selected corner",exact:true}).click();
    const selectedScreenPoint=originalVertexOutline.split(" ")[2].split(",").map(Number);
    const focusBox=(await diagram.getAttribute("viewBox")).split(" ").map(Number);
    assert.equal(focusBox[2],75);assert.equal(focusBox[3],75);
    assert.ok(Math.abs(focusBox[0]+focusBox[2]/2-selectedScreenPoint[0])<1e-9);
    assert.ok(Math.abs(focusBox[1]+focusBox[3]/2-selectedScreenPoint[1])<1e-9);
    await geoPreview.getByRole("button",{name:"Zoom in outline",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Focus selected corner",exact:true}).click();
    assert.equal((await diagram.getAttribute("viewBox")).split(" ")[2],"37.5");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue(),"51.9");
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.equal(await diagram.locator("polygon").getAttribute("points"),originalVertexOutline);
    await geoPreview.getByRole("button",{name:"Fit outline",exact:true}).click();
    assert.equal(await diagram.getAttribute("viewBox"),"0 0 300 300");

    await geoPreview.getByRole("button",{name:"Insert midpoint after selected",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),4);
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"3");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).isVisible(),true);
    assert.equal(await geoPreview.getByRole("button",{name:"Select geographic vertex 4",exact:true}).getAttribute("aria-pressed"),"true");
    assert.deepEqual(await cornerRows.locator("td:nth-child(2)").allTextContents(),["3 → 4","4 → 1"]);
    assert.ok((await cornerEdges.getByRole("heading").textContent()).includes("corner 4"));
    const midpoint=await geoPreview.locator("li").nth(3).textContent();
    const midpointNumbers=midpoint.split(", ").map(Number);
    assert.ok(Math.abs(midpointNumbers[0]-(-0.3995))<1e-12);
    assert.ok(Math.abs(midpointNumbers[1]-51.8005)<1e-12);
    assert.ok(Math.abs(Number(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue())-51.8005)<1e-12);
    await geoPreview.getByRole("button",{name:"Insert midpoint after selected",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),5);
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"4");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).isVisible(),true);
    assert.ok(Math.abs(Number(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue())-51.80025)<1e-12);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),4);

    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),3);
    await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").nth(3).textContent(),midpoint);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();

    await geoPreview.getByText("Local georeferenced reference image",{exact:true}).click();
    await geoPreview.getByLabel("Local reference image",{exact:true}).setInputFiles("tests/fixtures/roof.png");
    for(const [side,value] of Object.entries({west:"-0.401",south:"51.799",east:"-0.398",north:"51.802"}))await geoPreview.getByLabel(`Image ${side} bound`,{exact:true}).fill(value);
    await geoPreview.getByLabel("Image source reference",{exact:true}).fill("Synthetic test source");
    await geoPreview.getByLabel("Image capture date",{exact:true}).fill("2026-01-15");
    await geoPreview.getByLabel("Image rights and alignment notes",{exact:true}).fill("Synthetic fixture only; alignment unverified");
    await geoPreview.getByRole("button",{name:"Apply reference image bounds",exact:true}).click();
    assert.equal(await diagram.locator("image").count(),1);
    assert.ok((await diagram.locator("image").getAttribute("href")).startsWith("data:image/png"));
    assert.ok(Number(await diagram.locator("image").getAttribute("width"))>0);
    const comparisonOutline=await diagram.locator("polygon").getAttribute("points");
    const edgeLabels=diagram.locator('g[aria-label="Preliminary edge length labels"] text');
    assert.equal(await edgeLabels.count(),0);
    await geoPreview.getByLabel("Show preliminary edge lengths",{exact:true}).check();
    const edgeRows=geoPreview.getByRole("region",{name:"Preliminary geographic distances"}).locator("tbody tr");
    assert.equal(await edgeLabels.count(),await edgeRows.count());
    for(let i=0;i<await edgeRows.count();i++){
      const cells=await edgeRows.nth(i).locator("td").allTextContents();
      assert.equal(await edgeLabels.nth(i).textContent(),`${cells[0].replaceAll(" ","")}: ~${cells[1]} m`);
    }
    assert.equal(await diagram.locator("polygon").getAttribute("points"),comparisonOutline);
    await geoPreview.getByLabel("Show preliminary edge lengths",{exact:true}).uncheck();
    assert.equal(await edgeLabels.count(),0);

    await diagram.focus();
    await page.keyboard.press("Home");
    assert.equal(await diagram.getAttribute("viewBox"),"0 0 300 300");
    await page.keyboard.press("ArrowRight");
    assert.equal(await diagram.getAttribute("viewBox"),"30 0 300 300");
    await page.keyboard.press("ArrowUp");
    assert.equal(await diagram.getAttribute("viewBox"),"30 -30 300 300");
    await page.keyboard.press("Equal");
    assert.equal(await diagram.getAttribute("viewBox"),"105 45 150 150");
    await page.keyboard.press("Minus");
    assert.equal(await diagram.getAttribute("viewBox"),"30 -30 300 300");
    assert.equal(await diagram.locator("polygon").getAttribute("points"),comparisonOutline);
    await page.keyboard.press("Home");
    const dragBox=await diagram.boundingBox();
    await page.mouse.move(dragBox.x+dragBox.width/2,dragBox.y+dragBox.height/2);
    await page.mouse.down();
    await page.mouse.move(dragBox.x+dragBox.width/2+20,dragBox.y+dragBox.height/2+10,{steps:4});
    await page.mouse.up();
    const [dragX,dragY,dragWidth]= (await diagram.getAttribute("viewBox")).split(" ").map(Number);
    assert.ok(dragX<0 && dragY<0);
    assert.equal(dragWidth,300);
    assert.equal(await diagram.locator("polygon").getAttribute("points"),comparisonOutline);
    const touchPan=geoPreview.getByLabel("Drag map with touch",{exact:true});
    assert.equal(await touchPan.isChecked(),false);
    const touchAction=()=>diagram.evaluate(el=>getComputedStyle(el).touchAction);
    assert.equal(await touchAction(),"auto");
    await touchPan.check();
    assert.equal(await touchAction(),"none");
    await geoPreview.getByRole("button",{name:"Move selected corner on map",exact:true}).click();
    assert.equal(await touchPan.isDisabled(),true);
    assert.equal(await touchAction(),"auto");
    await geoPreview.getByRole("button",{name:"Cancel map edit",exact:true}).click();
    assert.equal(await touchAction(),"none");
    await touchPan.uncheck();
    assert.equal(await touchAction(),"auto");
    const comparisonImage=await diagram.locator("image").getAttribute("href");
    await geoPreview.getByRole("button",{name:"Fit reference image",exact:true}).click();
    const imageView=(await diagram.getAttribute("viewBox")).split(' ').map(Number);
    const imageBox=await diagram.locator("image").evaluate(el=>({x:Number(el.getAttribute('x')),y:Number(el.getAttribute('y')),width:Number(el.getAttribute('width')),height:Number(el.getAttribute('height'))}));
    assert.ok(imageView[0]<=imageBox.x && imageView[1]<=imageBox.y);
    assert.ok(imageView[0]+imageView[2]>=imageBox.x+imageBox.width && imageView[1]+imageView[3]>=imageBox.y+imageBox.height);
    assert.equal(await diagram.locator("polygon").getAttribute("points"),comparisonOutline);
    assert.equal(await geoPreview.getByRole("button",{name:"Zoom out outline",exact:true}).isDisabled(),true);
    await geoPreview.getByRole("button",{name:"Zoom in outline",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Zoom out outline",exact:true}).click();
    assert.deepEqual((await diagram.getAttribute("viewBox")).split(' ').map(Number),imageView);
    await geoPreview.getByRole("button",{name:"Fit outline",exact:true}).click();
    assert.equal(await diagram.getAttribute("viewBox"),"0 0 300 300");

    const opacity=geoPreview.getByRole("slider",{name:"Reference image opacity",exact:true});
    await opacity.focus();await page.keyboard.press("Home");await page.keyboard.press("ArrowRight");
    assert.equal(await diagram.locator("image").getAttribute("opacity"),"0.15");
    await geoPreview.getByLabel("Show reference image",{exact:true}).uncheck();
    assert.equal(await diagram.locator("image").count(),0);
    assert.equal(await opacity.isDisabled(),true);
    assert.equal(await geoPreview.getByRole("button",{name:"Download applied image record",exact:true}).isEnabled(),true);
    assert.equal(await diagram.locator("polygon").getAttribute("points"),comparisonOutline);
    await geoPreview.getByLabel("Show reference image",{exact:true}).check();
    assert.equal(await diagram.locator("image").getAttribute("href"),comparisonImage);
    assert.equal(await diagram.locator("image").getAttribute("opacity"),"0.15");

    await geoPreview.getByLabel("Image capture date",{exact:true}).fill("10000-01-01");
    await geoPreview.getByRole("button",{name:"Apply reference image bounds",exact:true}).click();
    await geoPreview.getByText("Invalid image source details.",{exact:true}).waitFor();
    assert.equal(await diagram.locator("image").count(),1);
    await geoPreview.getByLabel("Image capture date",{exact:true}).fill("2026-01-15");
    await geoPreview.getByLabel("Image west bound",{exact:true}).fill("0");
    await geoPreview.getByRole("button",{name:"Apply reference image bounds",exact:true}).click();
    await geoPreview.getByRole("alert").waitFor();
    assert.equal(await diagram.locator("image").count(),1);
    await geoPreview.getByLabel("Image source reference",{exact:true}).fill("Unapplied source change");
    const appliedImageDetails=geoPreview.getByRole("region",{name:"Applied reference image details",exact:true});
    assert.ok((await appliedImageDetails.textContent()).includes("Synthetic test source"));
    assert.ok(!(await appliedImageDetails.textContent()).includes("Unapplied source change"));
    await appliedImageDetails.getByText("Pending image or metadata changes — apply valid bounds to update the preview and record.",{exact:true}).waitFor();

    const imageRecordPending=page.waitForEvent("download");
    await geoPreview.getByRole("button",{name:"Download applied image record",exact:true}).click();
    const imageRecordDownload=await imageRecordPending;
    assert.equal(imageRecordDownload.suggestedFilename(),"preliminary-reference-image.json");
    const imageRecordText=readFileSync(await imageRecordDownload.path(),"utf8");
    const imageRecord=JSON.parse(imageRecordText);
    assert.equal(imageRecord.status,"preliminary-unverified");
    assert.equal(imageRecord.image.sha256,createHash("sha256").update(readFileSync("tests/fixtures/roof.png")).digest("hex"));
    assert.equal(imageRecord.image.bytes,readFileSync("tests/fixtures/roof.png").length);
    assert.ok(imageRecord.image.width>0&&imageRecord.image.height>0);
    assert.equal(imageRecord.bounds.west,-0.401);
    assert.equal(imageRecord.sourceReference,"Synthetic test source");
    assert.equal(imageRecord.imageDate,"2026-01-15");
    assert.ok(!imageRecordText.includes("data:image"));
    const downloadMeasurement=async()=>{
      const pending=page.waitForEvent("download");
      await geoPreview.getByRole("button",{name:"Download geographic measurement record",exact:true}).click();
      return JSON.parse(readFileSync(await (await pending).path(),"utf8"));
    };
    const visibleMeasurement=await downloadMeasurement();
    assert.equal(visibleMeasurement.referenceImage.sha256,imageRecord.image.sha256);
    assert.deepEqual(visibleMeasurement.referenceImage.bounds,imageRecord.bounds);
    assert.ok(!JSON.stringify(visibleMeasurement).includes("data:image"));
    const downloadOutlineSvg=async()=>{
      const pending=page.waitForEvent("download");
      await geoPreview.getByRole("button",{name:"Download geographic outline SVG",exact:true}).click();
      return readFileSync(await (await pending).path(),"utf8");
    };
    const sourceSvg=await downloadOutlineSvg();
    assert.deepEqual(JSON.parse(sourceSvg.match(/<metadata>(.*?)<\/metadata>/)[1]).referenceImage,visibleMeasurement.referenceImage);
    assert.ok(sourceSvg.includes(imageRecord.image.sha256.slice(0,12)));
    assert.ok(!sourceSvg.includes("<image"));
    const spanTargetSelect=geoPreview.getByLabel("Measure span to corner");
    const previousSpanTarget=await spanTargetSelect.inputValue();
    const availableSpanTarget=await spanTargetSelect.locator("option").nth(1).getAttribute("value");
    await spanTargetSelect.selectOption(availableSpanTarget);
    const downloadSpan=async(name)=>{
      const pending=page.waitForEvent("download");
      await geoPreview.getByRole("button",{name,exact:true}).click();
      return readFileSync(await (await pending).path(),"utf8");
    };
    const spanJson=await downloadSpan("Download preliminary span review JSON");
    const sourceSpanSvg=await downloadSpan("Download preliminary span SVG");
    assert.deepEqual(JSON.parse(spanJson).referenceImage,visibleMeasurement.referenceImage);
    assert.deepEqual(JSON.parse(sourceSpanSvg.match(/<metadata>(.*?)<\/metadata>/)[1]).referenceImage,visibleMeasurement.referenceImage);
    assert.ok(!sourceSpanSvg.includes("<image"));
    const tracePitch=geoPreview.getByLabel("Assumed pitch (degrees)",{exact:true});
    await tracePitch.fill("30");
    const tracedPitchRecord=JSON.parse(await downloadSpan("Download preliminary pitch preview JSON"));
    assert.deepEqual(tracedPitchRecord.referenceImage,visibleMeasurement.referenceImage);
    assert.ok(tracedPitchRecord.grossSurfaceAreaM2>tracedPitchRecord.horizontalAreaM2);



    await geoPreview.getByLabel("Show reference image",{exact:true}).uncheck();
    assert.equal(await tracePitch.inputValue(),"30");
    assert.equal((await downloadMeasurement()).referenceImage,undefined);
    assert.ok(!(await downloadOutlineSvg()).includes("referenceImage"));
    assert.equal(JSON.parse(await downloadSpan("Download preliminary span review JSON")).referenceImage,undefined);
    assert.ok(!(await downloadSpan("Download preliminary span SVG")).includes("referenceImage"));
    await tracePitch.fill("");
    await spanTargetSelect.selectOption(previousSpanTarget);
    await geoPreview.getByLabel("Show reference image",{exact:true}).check();

    await geoPreview.getByRole("button",{name:"Reset fields to applied image",exact:true}).click();
    assert.equal(await geoPreview.getByLabel("Image west bound",{exact:true}).inputValue(),"-0.401");
    assert.equal(await geoPreview.getByLabel("Image source reference",{exact:true}).inputValue(),"Synthetic test source");
    await appliedImageDetails.getByText("Image fields match the applied record.",{exact:true}).waitFor();
    assert.equal(await geoPreview.getByRole("button",{name:"Reset fields to applied image",exact:true}).isDisabled(),true);
    assert.equal(await diagram.locator("image").getAttribute("href"),comparisonImage);
    await geoPreview.getByLabel("Local reference image",{exact:true}).setInputFiles({name:"replacement.png",mimeType:"image/png",buffer:readFileSync("tests/fixtures/roof.png")});
    await appliedImageDetails.getByText("Pending image or metadata changes — apply valid bounds to update the preview and record.",{exact:true}).waitFor();
    await geoPreview.getByRole("button",{name:"Reset fields to applied image",exact:true}).click();
    await appliedImageDetails.getByText("Image fields match the applied record.",{exact:true}).waitFor();

    const restoreRecordInput=geoPreview.getByLabel("Restore reference image record",{exact:true});
    await restoreRecordInput.setInputFiles({name:"wrong.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({...imageRecord,image:{...imageRecord.image,sha256:"0".repeat(64)}}))});
    await geoPreview.getByText("Record does not match the selected image. Select the original image file.",{exact:true}).waitFor();
    assert.equal(await diagram.locator("image").count(),1);
    await restoreRecordInput.setInputFiles({name:"record.json",mimeType:"application/json",buffer:Buffer.from(imageRecordText)});
    await geoPreview.getByRole("button",{name:"Download applied image record",exact:true}).waitFor();
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('input')).some(i=>i.value==='Synthetic test source'));
    assert.equal(await geoPreview.getByLabel("Image west bound",{exact:true}).inputValue(),"-0.401");
    assert.equal(await geoPreview.getByLabel("Image source reference",{exact:true}).inputValue(),"Synthetic test source");
    await appliedImageDetails.getByText("Image fields match the applied record.",{exact:true}).waitFor();

    await geoPreview.getByRole("button",{name:"Select geographic vertex 3",exact:true}).click();
    await geoPreview.getByLabel("Vertex latitude",{exact:true}).fill("51.8012");
    await geoPreview.getByRole("button",{name:"Fit reference image",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Pan outline east",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Remove reference image",exact:true}).click();
    assert.equal(await diagram.getAttribute("viewBox"),"0 0 300 300");
    assert.equal(await diagram.locator("polygon").getAttribute("points"),comparisonOutline);
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue(),"51.8012");
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).isDisabled(),true);
    const otherCorner=geoPreview.getByRole("button",{name:"Select geographic vertex 1",exact:true});
    assert.equal(await otherCorner.getAttribute("aria-disabled"),"true");
    await otherCorner.dispatchEvent("click");
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue(),"51.8012");
    await geoPreview.getByRole("button",{name:"Reset coordinate fields",exact:true}).click();
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).isDisabled(),false);
    await geoPreview.getByRole("button",{name:"Select geographic vertex 1",exact:true}).click();
    await geoPreview.getByText("Edit geographic vertex",{exact:true}).click();

    assert.equal(await diagram.locator("image").count(),0);
    assert.equal(await geoPreview.getByRole("button",{name:"Download applied image record",exact:true}).isDisabled(),true);
    assert.equal(await appliedImageDetails.count(),0);
    await geoPreview.getByLabel("Local reference image",{exact:true}).setInputFiles("tests/fixtures/roof.png");
    await geoPreview.getByLabel("Image west bound",{exact:true}).fill("-0.401");
    await geoPreview.getByRole("button",{name:"Apply reference image bounds",exact:true}).click();
    assert.equal(await diagram.locator("image").count(),1);


    await geoPreview.getByRole("button",{name:"Select geographic vertex 3",exact:true}).click();
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue(),"51.801");
    assert.equal(await geoPreview.getByRole("button",{name:"Select geographic vertex 3",exact:true}).getAttribute("aria-pressed"),"true");
    await geoPreview.getByLabel("Vertex latitude",{exact:true}).fill("51.8012");
    await geoPreview.getByRole("button",{name:"Zoom in outline",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Pan outline east",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Fit outline",exact:true}).click();
    assert.equal(await diagram.getAttribute("viewBox"),"0 0 300 300");
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue(),"51.8012");
    assert.equal(await geoPreview.locator("li").nth(2).textContent(),"-0.399, 51.801");
    await geoPreview.getByText("Edit geographic vertex",{exact:true}).click();
    await geoPreview.getByRole("button",{name:"Select geographic vertex 3",exact:true}).focus();
    await page.keyboard.press("Space");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).isVisible(),true);
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue(),"51.8012");
    await geoPreview.getByRole("button",{name:"Select geographic vertex 1",exact:true}).focus();
    await page.keyboard.press("Enter");
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"2");
    assert.equal(await geoPreview.getByLabel("Vertex latitude",{exact:true}).inputValue(),"51.8012");
    await geoPreview.getByRole("button",{name:"Reset coordinate fields",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Select geographic vertex 1",exact:true}).focus();
    await page.keyboard.press("Enter");
    assert.equal(await geoPreview.getByLabel("Geographic vertex",{exact:true}).inputValue(),"0");
    await geoPreview.getByText("Edit geographic vertex",{exact:true}).click();

    assert.equal(await diagram.getAttribute("viewBox"),"0 0 300 300");
    await geoPreview.getByRole("button",{name:"Zoom in outline",exact:true}).click();
    assert.equal(await diagram.getAttribute("viewBox"),"75 75 150 150");
    await geoPreview.getByRole("button",{name:"Pan outline east",exact:true}).click();
    assert.equal(await diagram.getAttribute("viewBox"),"90 75 150 150");
    await geoPreview.getByRole("button",{name:"Fit outline",exact:true}).click();
    assert.equal(await diagram.getAttribute("viewBox"),"0 0 300 300");
    await geoPreview.getByText("Edit geographic vertex",{exact:true}).click();
    await geoPreview.getByLabel("Vertex latitude",{exact:true}).fill("91");
    await geoPreview.getByRole("button",{name:"Apply geographic vertex",exact:true}).click();
    await geoPreview.getByRole("alert").waitFor();
    await geoPreview.getByLabel("Vertex latitude",{exact:true}).fill("51.8");
    await geoPreview.getByLabel("Vertex longitude",{exact:true}).fill("-0.4001");
    await geoPreview.getByRole("button",{name:"Apply geographic vertex",exact:true}).click();
    await geoPreview.getByText("Unsaved geographic changes — save a roof revision to retain them.",{exact:true}).waitFor();
    await geoInput.setInputFiles({name:"invalid-replacement.geojson",mimeType:"application/json",buffer:Buffer.from('{"type":"Point"}')});
    await geoPreview.getByRole("alert").waitFor();
    await geoInput.setInputFiles([]);
    assert.equal(await geoPreview.locator("li").count(),3);
    assert.deepEqual(await geoPreview.locator("svg g[role=button] text").allTextContents(),["1","2","3"]);
    await geoPreview.getByRole("button",{name:"Zoom in outline",exact:true}).click();
    assert.equal(await geoPreview.getByRole("group",{name:"Imported roof outline in longitude and latitude",exact:true}).locator("polygon").getAttribute("stroke-width"),"1");
    assert.equal(await geoPreview.locator("svg circle").first().getAttribute("r"),"1.5");
    assert.equal(await geoPreview.locator("svg g[role=button] text").first().getAttribute("font-size"),"6");
    await geoPreview.getByRole("button",{name:"Fit outline",exact:true}).click();
    assert.equal(await geoPreview.getByRole("group",{name:"Imported roof outline in longitude and latitude",exact:true}).locator("polygon").getAttribute("stroke-width"),"2");
    const csvPending=page.waitForEvent("download");
    await geoPreview.getByRole("button",{name:"Download geographic coordinates CSV",exact:true}).click();
    const csvDownload=await csvPending;
    assert.equal(csvDownload.suggestedFilename(),"preliminary-geographic-vertices.csv");
    const csvRows=readFileSync(await csvDownload.path(),"utf8").trim().split("\r\n");
    assert.equal(csvRows.length,4);
    assert.equal(csvRows[1],"1,-0.4001,51.8,EPSG:4326,preliminary-unverified");
    await geoPreview.getByText("Paste GeoJSON boundary",{exact:true}).click();
    await geoPreview.getByLabel("GeoJSON boundary text",{exact:true}).fill('{"type":"Point"}');
    await geoPreview.getByRole("button",{name:"Import pasted geographic outline",exact:true}).click();
    await geoPreview.getByRole("alert").waitFor();
    assert.equal(await geoPreview.locator("li").count(),3);
    const projectedVertices=(await geoPreview.getByRole("group",{name:"Imported roof outline in longitude and latitude",exact:true}).locator("polygon").getAttribute("points")).split(' ').map(p=>p.split(',').map(Number));
    const projectedRatio=(projectedVertices[1][0]-projectedVertices[0][0])/(projectedVertices[1][1]-projectedVertices[2][1]);
    assert.ok(Math.abs(projectedRatio-1.1*Math.cos(51.8005*Math.PI/180))<1e-7);
    assert.ok((await geoPreview.textContent()).includes("Local spherical equirectangular preview"));
    const areaPanel=geoPreview.getByRole("region",{name:"Preliminary geographic footprint area"});
    const footprint=Number(await areaPanel.locator("strong").textContent());
    const expectedFootprint=6371008.8**2*(0.0011*Math.PI/180)*(Math.sin(51.801*Math.PI/180)-Math.sin(51.8*Math.PI/180))/2;
    assert.ok(Math.abs(footprint-expectedFootprint)<0.01);
    assert.ok((await areaPanel.textContent()).includes("not adopted into quantities"));
    const measurementPending=page.waitForEvent("download");
    await geoPreview.getByRole("button",{name:"Download geographic measurement record",exact:true}).click();
    const measurementDownload=await measurementPending;
    assert.equal(measurementDownload.suggestedFilename(),"preliminary-geographic-measurements.json");
    const measurementRecord=JSON.parse(readFileSync(await measurementDownload.path(),"utf8"));
    assert.equal(measurementRecord.status,"preliminary-unverified");
    const {eastWestMetres,northSouthMetres}=measurementRecord.northAlignedFootprintExtents;
    const metresPerDegree=6371008.8*Math.PI/180;
    assert.ok(Math.abs(eastWestMetres-0.0011*metresPerDegree*Math.cos(51.8005*Math.PI/180))<1e-7);
    assert.ok(Math.abs(northSouthMetres-0.001*metresPerDegree)<1e-7);
    const extentText=await geoPreview.getByText(/^Approximate north-aligned footprint extents:/).textContent();
    assert.ok(extentText.includes(eastWestMetres.toFixed(2)));
    assert.ok(extentText.includes(northSouthMetres.toFixed(2)));
    assert.equal(measurementRecord.format,"jr-geographic-measurements");
    assert.ok(Math.abs(measurementRecord.footprintAreaSquareMetres-expectedFootprint)<0.0001);
    assert.deepEqual(measurementRecord.geometry.coordinates[0][0],[-0.4001,51.8]);
    assert.equal(measurementRecord.perimeterMetres,measurementRecord.edges.reduce((sum,e)=>sum+e.metres,0));
    const measurementCsvPending=page.waitForEvent("download");
    await geoPreview.getByRole("button",{name:"Download geographic measurements CSV",exact:true}).click();
    const measurementCsvDownload=await measurementCsvPending;
    assert.equal(measurementCsvDownload.suggestedFilename(),"preliminary-geographic-measurements.csv");
    const measurementRows=readFileSync(await measurementCsvDownload.path(),"utf8").trimEnd().split("\r\n").map(row=>row.split(","));
    assert.equal(measurementRows.length,measurementRecord.edges.length+5);
    measurementRecord.edges.forEach((edge,i)=>{
      assert.equal(Number(measurementRows[i+1][7]),edge.metres);
      assert.equal(Number(measurementRows[i+1][14]),measurementRecord.bearings[i].degrees);
      assert.equal(measurementRows[i+1][15],"degrees-clockwise-from-true-north");
      assert.equal(measurementRows[i+1][16],"spherical-initial-true-north");

      assert.deepEqual(measurementRows[i+1].slice(3,5).map(Number),measurementRecord.geometry.coordinates[0][i]);
      assert.equal(measurementRows[i+1][11],"preliminary-unverified");
    });
    assert.equal(Number(measurementRows.at(-4)[7]),measurementRecord.perimeterMetres);
    assert.equal(Number(measurementRows.at(-3)[7]),measurementRecord.footprintAreaSquareMetres);
    assert.deepEqual(measurementRows.at(-2).slice(7,10),[String(eastWestMetres),"m",measurementRecord.methods.footprintExtents]);
    assert.deepEqual(measurementRows.at(-1).slice(7,10),[String(northSouthMetres),"m",measurementRecord.methods.footprintExtents]);
    const distancePanel=geoPreview.getByRole("region",{name:"Preliminary geographic distances"});
    assert.deepEqual(measurementRecord.bearings.map(b=>[b.from,b.to]),[[1,2],[2,3],[3,1]]);
    assert.deepEqual(await distancePanel.locator("tbody tr td:nth-child(3)").allTextContents(),measurementRecord.bearings.map(b=>((Math.round(b.degrees*10)%3600)/10).toFixed(1)));

    assert.equal(await distancePanel.locator("tbody tr").count(),3);
    assert.ok((await distancePanel.textContent()).includes("Approximate perimeter:"));
    const distanceDownloadPending=page.waitForEvent("download");
    await geoPreview.getByRole("button",{name:"Download geographic distance record",exact:true}).click();
    const distanceDownload=await distanceDownloadPending;
    assert.equal(distanceDownload.suggestedFilename(),"preliminary-geographic-distances.json");
    const distanceRecord=JSON.parse(readFileSync(await distanceDownload.path(),"utf8"));
    assert.equal(distanceRecord.status,"preliminary-unverified");
    assert.deepEqual(distanceRecord.geometry.coordinates[0][0],[-0.4001,51.8]);
    assert.equal(distanceRecord.edges.length,3);
    assert.equal(distanceRecord.perimeterMetres,distanceRecord.edges.reduce((sum,e)=>sum+e.metres,0));
    await geoPreview.getByLabel("Show preliminary edge lengths",{exact:true}).check();
    const svgPending=page.waitForEvent("download");
    await geoPreview.getByRole("button",{name:"Download geographic outline SVG",exact:true}).click();
    const svgDownload=await svgPending;
    assert.equal(svgDownload.suggestedFilename(),"preliminary-geographic-outline.svg");
    const svgData=await page.evaluate(text=>{
      const doc=new DOMParser().parseFromString(text,'image/svg+xml');
      return {edgeLabels:Array.from(doc.querySelectorAll('g[aria-label="Preliminary edge length labels"] text')).map(el=>el.textContent),errors:doc.querySelectorAll('parsererror').length,points:doc.querySelector('polygon')?.getAttribute('points'),corners:doc.querySelectorAll('circle').length,metadata:JSON.parse(doc.querySelector('metadata').textContent),text:doc.documentElement.textContent};
    },readFileSync(await svgDownload.path(),"utf8"));
    assert.equal(svgData.errors,0);assert.equal(svgData.corners,3);
    assert.deepEqual(svgData.edgeLabels,measurementRecord.edges.map(edge=>`${edge.from}→${edge.to}: ~${edge.metres.toFixed(2)} m`));
    assert.deepEqual(svgData.edgeLabels,await diagram.locator('g[aria-label="Preliminary edge length labels"] text').allTextContents());
    await geoPreview.getByLabel("Show preliminary edge lengths",{exact:true}).uncheck();
    assert.equal(svgData.points,await diagram.locator("polygon").getAttribute("points"));
    assert.deepEqual(svgData.metadata.geometry,measurementRecord.geometry);
    assert.match(svgData.text,/Unverified. Do not measure from drawing/);
    const geoDownloadPending=page.waitForEvent("download");
    await geoPreview.getByRole("button",{name:"Download validated GeoJSON outline"}).click();
    const geoDownload=await geoDownloadPending;
    assert.equal(geoDownload.suggestedFilename(),"preliminary-roof-outline.geojson");
    const exportedGeo=JSON.parse(readFileSync(await geoDownload.path(),"utf8"));
    assert.equal(exportedGeo.properties.status,"preliminary-unverified");
    assert.deepEqual(exportedGeo.geometry.coordinates,[[[-0.4001,51.8],[-0.399,51.8],[-0.399,51.801],[-0.4001,51.8]]]);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    await geoPreview.getByRole("button",{name:"Save geographic roof revision",exact:true}).click();
    await saved("roof");
    await page.reload();
    await sketch.getByText("Preview georeferenced roof outline",{exact:true}).click();
    await geoPreview.getByRole("status").waitFor();
    assert.equal(await geoPreview.locator("li").count(),3);
    await geoPreview.getByText("Geographic outline matches the saved roof revision.",{exact:true}).waitFor();
    assert.ok(Math.abs(Number(await areaPanel.locator("strong").textContent())-expectedFootprint/1.1)<0.01);
    assert.equal(await diagram.locator("image").count(),0); // local imagery is intentionally not persisted
    const undoDownloadPending=page.waitForEvent("download");
    await geoPreview.getByRole("button",{name:"Download validated GeoJSON outline"}).click();
    const undoDownload=await undoDownloadPending;
    assert.deepEqual(JSON.parse(readFileSync(await undoDownload.path(),"utf8")).geometry.coordinates,JSON.parse(validGeo).coordinates);
    assert.equal(await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).isDisabled(),true);
    const savedComparison=geoPreview.getByRole("region",{name:"Compare with saved roof outline"});
    assert.equal(await savedComparison.count(),0);
    await geoInput.setInputFiles({name:"working-outline.geojson",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(exportedGeo))});
    await savedComparison.waitFor();
    const revisionDrawing=savedComparison.getByRole("img",{name:"Saved and working roof outlines at the same scale"});
    const savedDrawing=(await revisionDrawing.locator('[aria-label="Saved outline"]').getAttribute("points")).split(" ");
    const workingDrawing=(await revisionDrawing.locator('[aria-label="Working outline"]').getAttribute("points")).split(" ");
    assert.notEqual(savedDrawing[0],workingDrawing[0]);
    assert.deepEqual(savedDrawing.slice(1),workingDrawing.slice(1));

    const footprintComparison=await savedComparison.getByRole("row",{name:/Footprint/}).locator("td").allTextContents();
    assert.equal(footprintComparison[0],(expectedFootprint/1.1).toFixed(2));
    assert.equal(footprintComparison[1],expectedFootprint.toFixed(2));
    assert.ok(footprintComparison[2].startsWith("+"));
    assert.deepEqual(await savedComparison.getByRole("row",{name:/Corners/}).locator("td").allTextContents(),["3","3","0"]);
    const [revisionComparisonDownload]=await Promise.all([
      page.waitForEvent("download"),
      savedComparison.getByRole("button",{name:"Download roof revision comparison JSON",exact:true}).click(),
    ]);
    assert.equal(revisionComparisonDownload.suggestedFilename(),"preliminary-roof-revision-comparison.json");
    const revisionReview=JSON.parse(readFileSync(await revisionComparisonDownload.path(),"utf8"));
    assert.equal(revisionReview.status,"preliminary-unverified");
    const [revisionDrawingDownload]=await Promise.all([
      page.waitForEvent("download"),
      savedComparison.getByRole("button",{name:"Download roof revision comparison SVG",exact:true}).click(),
    ]);
    assert.equal(revisionDrawingDownload.suggestedFilename(),"preliminary-roof-revision-comparison.svg");
    const revisionSvg=readFileSync(await revisionDrawingDownload.path(),"utf8");
    assert.deepEqual(JSON.parse(revisionSvg.match(/<metadata>(.*?)<\/metadata>/)[1]),revisionReview);
    assert.ok(revisionSvg.includes(`points="${workingDrawing.join(" ")}"`));
    assert.ok(!revisionSvg.includes("<image"));

    assert.deepEqual(revisionReview.saved.geometry,JSON.parse(validGeo));
    assert.deepEqual(revisionReview.working.geometry,exportedGeo.geometry);
    assert.equal(revisionReview.working.footprintAreaSquareMetres.toFixed(2),footprintComparison[1]);
    assert.equal(revisionReview.change.footprintAreaSquareMetres,revisionReview.working.footprintAreaSquareMetres-revisionReview.saved.footprintAreaSquareMetres);

    await geoPreview.getByRole("button",{name:"Restore saved geographic outline",exact:true}).click();
    assert.equal(await savedComparison.count(),0);
    await geoInput.setInputFiles({name:"review.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({...revisionReview,saved:null,change:{footprintAreaSquareMetres:999999}}))});
    await savedComparison.waitFor();
    assert.deepEqual(await savedComparison.getByRole("row",{name:/Footprint/}).locator("td").allTextContents(),footprintComparison);
    await geoPreview.getByRole("button",{name:"Restore saved geographic outline",exact:true}).click();
    assert.equal(await savedComparison.count(),0);
    await geoPreview.getByRole("button",{name:"Clear geographic preview",exact:true}).click();
    await geoPreview.getByText("Preview cleared; the saved geographic outline is unchanged.",{exact:true}).waitFor();
    assert.equal(await areaPanel.count(),0);
    await geoPreview.getByRole("button",{name:"Restore saved geographic outline",exact:true}).click();
    await geoPreview.getByText("Geographic outline matches the saved roof revision.",{exact:true}).waitFor();
    assert.equal(await geoPreview.locator("li").count(),3);
    assert.equal(await geoPreview.getByRole("button",{name:"Restore saved geographic outline",exact:true}).count(),0);
    await geoPreview.getByRole("button",{name:"Remove saved geographic outline",exact:true}).click();
    await saved("roof");
    await page.reload();
    await sketch.getByText("Preview georeferenced roof outline",{exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),0);
    await geoPreview.getByText("No geographic outline saved.",{exact:true}).waitFor();
    assert.equal(await geoPreview.getByRole("button",{name:"Remove saved geographic outline",exact:true}).count(),0);



    assert.equal(await geoPreview.getByRole("group", {name:"Imported roof outline in longitude and latitude"}).count(),0);
    await geoInput.setInputFiles({name:"bad.geojson",mimeType:"application/json",buffer:Buffer.from('{"type":"Point"}')});
    await geoPreview.getByRole("alert").waitFor();
    assert.equal(await geoPreview.locator("li").count(),0);
    const singlePartRoof={type:"MultiPolygon",coordinates:[JSON.parse(validGeo).coordinates]};
    await geoInput.setInputFiles({name:"single-part-roof.geojson",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(singlePartRoof))});
    await geoPreview.getByRole("button",{name:"Clear geographic preview"}).click();
    assert.equal(await geoPreview.locator("li").count(),0);
    assert.equal(await geoInput.inputValue(), "");
    // A delayed replacement must not resurrect a preview the user cleared.
    const roofWithElevations=JSON.parse(validGeo);
    roofWithElevations.coordinates[0]=roofWithElevations.coordinates[0].map(([lon,lat],i)=>[lon,lat,i===3?100:100+i]);
    await geoInput.setInputFiles({name:"roof-with-elevations.geojson",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(roofWithElevations))});
    await geoPreview.getByText("3 geographic boundary points loaded. Longitude, latitude in degrees; not metres.",{exact:true}).waitFor();
    await page.evaluate(() => {
      window.__originalGeoFileText = File.prototype.text;
      File.prototype.text = function () {
        const file = this;
        return new Promise(resolve => { window.__releaseGeoRead = async () => resolve(await window.__originalGeoFileText.call(file)); });
      };
    });
    try {
      await geoPreview.getByRole("button",{name:"Zoom in outline",exact:true}).click();
      const beforeCancelView=await diagram.getAttribute("viewBox");
      const beforeCancelPoints=await geoPreview.locator("li").allTextContents();
      const beforeCancelUndo=await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).isDisabled();
      await geoInput.setInputFiles({name:"cancelled.geojson",mimeType:"application/json",buffer:Buffer.from(quadGeo)});
      const boundaryExportNames=["Download geographic outline SVG","Download geographic distance record","Download geographic measurement record","Download geographic measurements CSV","Download validated GeoJSON outline","Download geographic coordinates CSV"];
      for(const name of boundaryExportNames)assert.equal(await geoPreview.getByRole("button",{name,exact:true}).isDisabled(),true,`${name} must wait for import validation`);
      await geoPreview.getByRole("button",{name:"Cancel geographic import",exact:true}).click();
      for(const name of boundaryExportNames)assert.equal(await geoPreview.getByRole("button",{name,exact:true}).isDisabled(),false,`${name} must recover after cancellation`);
      assert.equal(await geoPreview.getByRole("button",{name:"Save geographic roof revision",exact:true}).isDisabled(),false);
      await page.evaluate(async () => { await window.__releaseGeoRead(); });
      assert.deepEqual(await geoPreview.locator("li").allTextContents(),beforeCancelPoints);
      assert.equal(await diagram.getAttribute("viewBox"),beforeCancelView);
      assert.equal(await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).isDisabled(),beforeCancelUndo);
      assert.equal(await geoPreview.getByRole("button",{name:"Cancel geographic import",exact:true}).count(),0);
      assert.equal(await geoPreview.getByRole("alert").count(),0);
      await geoInput.setInputFiles({name:"delayed.geojson",mimeType:"application/json",buffer:Buffer.from(validGeo)});
      assert.equal(await geoPreview.getByRole("button",{name:"Save geographic roof revision",exact:true}).isDisabled(),true);
      await geoPreview.getByText("Reading geographic outline… Saving and boundary downloads are unavailable until validation finishes.",{exact:true}).waitFor();
      await geoPreview.getByRole("button",{name:"Clear geographic preview"}).click();
      await page.evaluate(async () => { await window.__releaseGeoRead(); });
      assert.equal(await geoPreview.locator("li").count(),0);
      assert.equal(await geoPreview.getByRole("status").count(),0);
      assert.equal(await geoPreview.getByText("Reading geographic outline… Saving and boundary downloads are unavailable until validation finishes.",{exact:true}).count(),0);
    } finally {
      await page.evaluate(() => { File.prototype.text = window.__originalGeoFileText; delete window.__originalGeoFileText; delete window.__releaseGeoRead; });
    }
    await geoPreview.getByText("Paste GeoJSON boundary",{exact:true}).click();
    await geoPreview.getByLabel("GeoJSON boundary text",{exact:true}).fill(validGeo);
    await geoPreview.getByRole("button",{name:"Import pasted geographic outline",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),3);
    assert.equal(await geoPreview.getByLabel("GeoJSON boundary text",{exact:true}).inputValue(),"");
    assert.equal(await geoPreview.getByRole("button",{name:"Import pasted geographic outline",exact:true}).isDisabled(),true);
    // Replacement imports share edit history; rejected and identical imports preserve redo.
    await geoInput.setInputFiles({name:"replacement.geojson",mimeType:"application/json",buffer:Buffer.from(quadGeo)});
    await geoPreview.getByText("4 geographic boundary points loaded. Longitude, latitude in degrees; not metres.",{exact:true}).waitFor();
    assert.equal(await geoPreview.locator("li").count(),4);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.deepEqual(await geoPreview.locator("li").allTextContents(),["-0.4, 51.8","-0.399, 51.8","-0.399, 51.801"]);
    await geoInput.setInputFiles({name:"bad.geojson",mimeType:"application/json",buffer:Buffer.from('{"type":"Point"}')});
    await geoPreview.getByRole("alert").waitFor();
    assert.equal(await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).isDisabled(),false);
    await geoInput.setInputFiles({name:"same.geojson",mimeType:"application/json",buffer:Buffer.from(validGeo)});
    await geoPreview.getByText("Reading geographic outline… Saving and boundary downloads are unavailable until validation finishes.",{exact:true}).waitFor({state:"hidden"});
    assert.equal(await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).isDisabled(),false);
    await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),4);
    await geoPreview.getByLabel("GeoJSON boundary text",{exact:true}).fill(validGeo);
    await geoPreview.getByRole("button",{name:"Import pasted geographic outline",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),3);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.equal(await geoPreview.locator("li").count(),4);
    await geoPreview.getByLabel("GeoJSON boundary text",{exact:true}).fill(validGeo);
    await geoPreview.getByRole("button",{name:"Import pasted geographic outline",exact:true}).click();
    assert.equal(await geoPreview.getByRole("button",{name:"Redo geographic edit",exact:true}).isDisabled(),true);
    await geoPreview.getByRole("button",{name:"Clear geographic preview"}).click();
    // The same local file must be selectable again after clearing the preview.
    await geoInput.setInputFiles({name:"roof.geojson",mimeType:"application/json",buffer:Buffer.from(validGeo)});
    await geoPreview.getByText("3 geographic boundary points loaded. Longitude, latitude in degrees; not metres.",{exact:true}).waitFor();
    assert.equal(await geoPreview.locator("li").count(),3);
    assert.equal(await geoInput.inputValue(), "");
    await geoPreview.getByText("Local georeferenced reference image",{exact:true}).click();
    await geoPreview.getByLabel("Local reference image",{exact:true}).setInputFiles("tests/fixtures/roof.png");
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('label')).find(l=>l.textContent==='Restore reference image record')?.querySelector('input')?.disabled===false);
    await geoPreview.getByLabel("Restore reference image record",{exact:true}).setInputFiles({name:"source.json",mimeType:"application/json",buffer:Buffer.from(imageRecordText)});
    await geoPreview.getByRole("button",{name:"Save image source roof revision",exact:true}).click();
    await saved("roof");await page.reload();
    await sketch.getByText("Preview georeferenced roof outline",{exact:true}).click();
    await geoPreview.getByText("Local georeferenced reference image",{exact:true}).click();
    await geoPreview.getByRole("region",{name:"Saved image source record",exact:true}).waitFor();
    const savedSourcePanel=geoPreview.getByRole("region",{name:"Saved image source record",exact:true});
    const evidenceCard=page.locator(".survey-evidence-card").filter({has:page.getByRole("heading",{name:"Main warehouse",exact:true})});
    await evidenceCard.getByText("Saved measurement evidence — preliminary review",{exact:true}).click();
    assert.ok((await evidenceCard.innerText()).includes("Entered roof area (basis to verify)"));
    assert.ok((await evidenceCard.innerText()).includes("WGS84 horizontal footprint (spherical, approximate)"));
    assert.ok((await evidenceCard.innerText()).includes(imageRecord.image.sha256));
    assert.ok((await evidenceCard.innerText()).includes("Preliminary measurements do not update estimates"));
    await evidenceCard.getByText("Saved measurement evidence — preliminary review",{exact:true}).click();
    assert.ok((await savedSourcePanel.textContent()).includes("Synthetic test source"));
    assert.ok((await savedSourcePanel.textContent()).includes(imageRecord.image.sha256));
    const savedSourcePending=page.waitForEvent("download");
    await savedSourcePanel.getByRole("button",{name:"Download saved image source record",exact:true}).click();
    const savedSourceDownload=await savedSourcePending;
    assert.equal(savedSourceDownload.suggestedFilename(),"saved-reference-image.json");
    assert.deepEqual(JSON.parse(readFileSync(await savedSourceDownload.path(),"utf8")),imageRecord);
    assert.equal(await geoPreview.getByRole("button",{name:"Restore saved image source record",exact:true}).isDisabled(),true);

    assert.equal(await diagram.locator("image").count(),0);
    await geoPreview.getByLabel("Local reference image",{exact:true}).setInputFiles("tests/fixtures/roof.png");
    await geoPreview.getByRole("button",{name:"Restore saved image source record",exact:true}).click();
    assert.equal(await diagram.locator("image").count(),1);
    assert.equal(await geoPreview.getByLabel("Image source reference",{exact:true}).inputValue(),"Synthetic test source");
    await geoPreview.getByRole("button",{name:"Select geographic vertex 1",exact:true}).click();
    await geoPreview.getByLabel("Vertex latitude",{exact:true}).fill("51.798");
    await geoPreview.getByRole("button",{name:"Apply geographic vertex",exact:true}).click();
    assert.ok((await savedSourcePanel.getByRole("alert").textContent()).includes("Saved image bounds do not cover the current roof boundary"));
    assert.equal(await savedSourcePanel.getByRole("button",{name:"Restore saved image source record",exact:true}).isDisabled(),true);
    assert.equal(await geoPreview.getByRole("button",{name:"Save image source roof revision",exact:true}).isDisabled(),true);
    const appliedSourcePanel=geoPreview.getByRole("region",{name:"Applied reference image details",exact:true});
    assert.ok((await appliedSourcePanel.getByRole("alert").textContent()).includes("Apply corrected source bounds or undo"));
    const staleSourcePending=page.waitForEvent("download");
    await savedSourcePanel.getByRole("button",{name:"Download saved image source record",exact:true}).click();
    const staleSourceDownload=await staleSourcePending;
    assert.deepEqual(JSON.parse(readFileSync(await staleSourceDownload.path(),"utf8")),imageRecord);
    await geoPreview.getByRole("button",{name:"Undo geographic edit",exact:true}).click();
    assert.equal(await savedSourcePanel.getByRole("alert").count(),0);
    assert.equal(await appliedSourcePanel.getByRole("alert").count(),0);
    assert.equal(await geoPreview.getByRole("button",{name:"Save image source roof revision",exact:true}).isDisabled(),false);

    assert.equal(await savedSourcePanel.getByRole("button",{name:"Restore saved image source record",exact:true}).isDisabled(),false);
    await geoPreview.getByRole("button",{name:"Remove saved image source record",exact:true}).click();
    await saved("roof");await page.reload();
    await sketch.getByText("Preview georeferenced roof outline",{exact:true}).click();
    assert.equal(await geoPreview.getByRole("region",{name:"Saved image source record",exact:true}).count(),0);
    await geoPreview.getByRole("button",{name:"Clear geographic preview"}).click();

  }

  const downloadButton = sketch.getByRole("button", { name: "Download preliminary measurement record" });
  const calculate = () => sketch.getByRole("button", { name: "Calculate preliminary measurements" }).click();
  async function plot(x, y) {
    const svg = sketch.getByRole("img", {name:"Interactive roof plan sketch: click or tap to add points", exact:true});
    await svg.scrollIntoViewIfNeeded();
    const point = await svg.evaluate((element, coordinates) => {
      const p = new DOMPoint(...coordinates).matrixTransform(element.getScreenCTM());
      return { x: p.x, y: p.y };
    }, [x, y]);
    await page.mouse.click(point.x, point.y);
  }
  async function downloadMeasurement() {
    const pending = page.waitForEvent("download");
    await downloadButton.click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), "preliminary-roof-measurement.json");
    return JSON.parse(readFileSync(await download.path(), "utf8"));
  }
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await sketch.getByRole("button", { name: "Clear sketch", exact: true }).click();
    assert.equal(await downloadButton.count(), 0);
    await sketch.getByRole("button", { name: "1. Draw boundary", exact: true }).click();
    for (const point of [[100, 100], [500, 100], [500, 300], [100, 300]]) await plot(...point);
    await sketch.getByRole("button", { name: "2. Mark calibration", exact: true }).click();
    await plot(100, 100); await plot(500, 100);
    await sketch.getByLabel("Verified calibration distance (metres)").fill("20");
    await sketch.getByLabel("Roof pitch (degrees, optional)").fill("");
    await calculate();
    const record = await downloadMeasurement();
    assert.equal(record.format, "jr-roof-measurement");
    assert.equal(record.version, 1);
    assert.ok(Number.isFinite(Date.parse(record.exportedAt)));
    assert.match(record.limitations, /not an approved survey or payment quantity/);
    assert.equal(record.measurement.status, "preliminary-unverified");
    assert.equal(record.plan.vertices.length, 4);
    assert.equal(record.plan.calibrationPoints.length, 2);
    assert.equal(record.plan.actualDistanceMetres, 20);
    assert.equal(record.plan.pitchDegrees, null);
    assert.equal(record.measurement.surfaceAreaM2, null);
    assert.ok(Math.abs(record.measurement.planAreaM2 - 200) < 0.5);
    assert.ok(Math.abs(record.measurement.perimeterM - 60) < 0.1);
    assert.equal(record.measurement.edgeLengthsM.length, 4);
    await sketch.getByText("Calibration sensitivity", { exact: true }).click();
    await sketch.getByLabel("Calibration distance tolerance ± metres").fill("1");
    const sensitivity = sketch.locator("details").filter({has: page.getByText("Calibration sensitivity", {exact:true})});
    assert.match(await sensitivity.getByRole("status").innerText(), /Plan area range:/);
    assert.match(await sensitivity.getByRole("status").innerText(), /Saved measurements are unchanged/);
    assert.deepEqual((await downloadMeasurement()).measurement, record.measurement);
    await sketch.getByLabel("Calibration distance tolerance ± metres").fill("20");
    await sensitivity.getByRole("alert").waitFor();
    assert.equal(await sensitivity.getByRole("status").count(), 0);
    await sketch.getByLabel("Calibration distance tolerance ± metres").fill("0");
    await sensitivity.getByRole("status").waitFor();

    assert.equal("image" in record, false);
    await sketch.getByLabel("Roof pitch (degrees, optional)").fill("60");
    assert.equal(await downloadButton.count(), 0);
    await calculate();
    const pitched = await downloadMeasurement();
    assert.ok(Math.abs(pitched.measurement.surfaceAreaM2 - 400) < 1);
    await sketch.getByLabel("Verified calibration distance (metres)").fill("10");
    assert.equal(await downloadButton.count(), 0);
    await calculate();
    const rescaled = await downloadMeasurement();
    assert.ok(Math.abs(rescaled.measurement.planAreaM2 - 50) < 0.2);
    await sketch.getByText("Edit boundary points", { exact: true }).click();
    await sketch.getByLabel("Boundary point", { exact: true }).selectOption("2");
    await sketch.getByLabel("Point X (0–1000)").fill("1001");
    await sketch.getByRole("button", { name: "Apply point", exact: true }).click();
    await sketch.getByRole("alert").getByText(/Enter finite coordinates/).waitFor();
    assert.equal((await downloadMeasurement()).plan.vertices[2].x, rescaled.plan.vertices[2].x);
    await sketch.getByLabel("Point X (0–1000)").fill("500");
    await sketch.getByLabel("Point Y (0–600)").fill("500");
    await sketch.getByRole("button", { name: "Apply point", exact: true }).click();
    assert.equal(await downloadButton.count(), 0);
    await calculate();
    const edited = await downloadMeasurement();
    assert.deepEqual(edited.plan.vertices[2], { x: 500, y: 500 });
    assert.ok(Math.abs(edited.measurement.planAreaM2 - 75) < 0.3);
    await sketch.getByRole("button", { name: "Save preliminary roof plan revision", exact: true }).click();
    await saved("roof");
    await page.reload();
    await sketch.getByRole("button", { name: "Calculate preliminary measurements", exact: true }).waitFor();
    await calculate();
    assert.deepEqual((await downloadMeasurement()).plan.vertices[2], { x: 500, y: 500 });
    await sketch.getByText("Edit boundary points", { exact: true }).click();
    await sketch.getByLabel("Boundary point", { exact: true }).selectOption("2");
    await sketch.getByRole("button", { name: "Remove selected point", exact: true }).click();
    assert.equal(await downloadButton.count(), 0);
    await calculate();
    assert.equal((await downloadMeasurement()).plan.vertices.length, 3);
    // Restore the removed corner before testing the existing Undo control.
    await sketch.getByRole("button", { name: "1. Draw boundary", exact: true }).click();
    await plot(50, 200);
    await sketch.getByRole("button", { name: "Undo boundary point", exact: true }).click();
    assert.equal(await downloadButton.count(), 0);
    await calculate();
    assert.equal((await downloadMeasurement()).plan.vertices.length, 3);
    await sketch.getByRole("button", { name: "Clear sketch", exact: true }).click();
    await calculate();
    assert.equal(await downloadButton.count(), 0);
    await sketch.getByRole("alert").waitFor();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const defect = section("Record a defect");
  await choose(defect, "Defect roof", "Main warehouse");
  await choose(defect, "Defect category", "Corrosion / perforation");
  await choose(defect, "Defect severity", "High");
  await fill(defect, {
    "Defect location / grid": "Ridge A1",
    "Affected quantity": 5,
    "Defect evidence description": "Synthetic defect - not a real observation",
    "Recommended action / investigation":
      "Investigate fragility and confirm design before access",
    "Defect technical assumptions / limits":
      "No structural assessment or access approval",
  });
  await choose(defect, "Affected unit", "m");
  await defect
    .getByRole("button", { name: "Save defect", exact: true })
    .click();
  await saved("defect");
  const upload = section("Upload photographic evidence");
  await upload
    .getByRole("button", { name: "Capture current GPS for these photos" })
    .click();
  await upload.getByText(/GPS: 51.880000/).waitFor();
  const defectSelect = upload.getByLabel("Link photograph to defect", { exact: true });
  await defectSelect.selectOption({ label: "Ridge A1 / Corrosion / perforation" });
  await choose(upload, "Photo roof", "Annexe");
  assert.equal(await upload.getByText(/GPS: 51.880000/).count(), 0);
  assert.equal(await upload.getByRole("option", { name: "Ridge A1 / Corrosion / perforation" }).count(), 0);
  await choose(upload, "Photo roof", "Main warehouse");
  assert.equal(await defectSelect.inputValue(), "");
  await upload.getByRole("button", { name: "Capture current GPS for these photos" }).click();
  await upload.getByText(/GPS: 51.880000/).waitFor();
  await fill(upload, { "Photograph caption": "Synthetic roof evidence" });
  await choose(
    upload,
    "Link photograph to defect",
    "Ridge A1 / Corrosion / perforation",
  );
  await upload
    .getByLabel("Photo files (up to 10)", { exact: true })
    .setInputFiles("tests/fixtures/roof.png");
  await upload
    .getByRole("button", { name: "Save photo evidence", exact: true })
    .click();
  await page.getByRole("button", { name: "Annotate / revise photo" }).waitFor();
  await page.getByRole("button", { name: "Annotate / revise photo" }).click();
  await page
    .getByLabel("Marked area label", { exact: true })
    .fill("Synthetic corrosion mark");
  const surface = page.getByRole("img", { name: "Photo annotation surface" }),
    box = await surface.boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.65, {
    steps: 6,
  });
  await page.mouse.up();
  await page
    .getByRole("button", { name: "Save photo annotation revision" })
    .click();
  await page
    .getByText("1 marked areas · revision 2", { exact: true })
    .waitFor();
  await page.reload();
  await page.getByRole("button", { name: /Main warehouse · 100/ }).click();
  await page
    .getByText("1 marked areas · revision 2", { exact: true })
    .waitFor();
  await page.screenshot({
    path: "artifacts/issue-2-survey-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("link", { name: "Materials & Specifications", exact: true })
    .click();
  const material = section("Add material and specification source");
  await fill(material, {
    "Product / material": "Synthetic test roof panel",
    "Manufacturer / generic": "Test manufacturer - not a real product",
    "Manufacturer source URL (HTTPS)": "https://example.invalid/test-datasheet",
    "Source document / reference": "SYNTHETIC-DATASHEET-01",
    "Source revision / edition": "TEST revision A",
    "Source checked date": date,
    "Source review due date": future,
    "Specification, properties and limitations":
      "Synthetic test product. λ properties and technical suitability require verification.",
    "Budget unit rate (£, optional)": "20.00",
    "Rate source / quotation reference":
      "Synthetic test rate - not a commercial quotation",
    "Rate date": date,
  });
  await choose(material, "Material category", "Roof covering");
  await choose(material, "Material unit", "m²");
  await material.getByRole("button", { name: "Save material source" }).click();
  await page
    .getByRole("heading", { name: "Synthetic test roof panel", exact: true })
    .waitFor();
  await page
    .getByLabel("Search materials and source references")
    .fill("DATASHEET-01");
  await page
    .getByRole("heading", { name: "Synthetic test roof panel", exact: true })
    .waitFor();
  await page
    .getByRole("link", { name: "Estimating & Tenders", exact: true })
    .click();
  const estimate = section("New tender option");
  const optionDetails = (title) => ({
    "Option title": title,
    "Included scope": "Synthetic test scope only",
    Exclusions: "Engineering, strengthening and statutory approvals excluded",
    "Pricing and technical assumptions":
      "All rates are synthetic. Re-measure before live use.",
    "Commercial / payment terms": "Test terms - no commercial offer",
    "Quotation valid until": future,
  });
  await fill(estimate, optionDetails("Option A - synthetic overcladding"));
  await choose(
    estimate,
    "Material source 1",
    "Synthetic test roof panel · revision 1",
  );
  await choose(estimate, "Roof for cost line 1", "Main warehouse");
  await choose(estimate, "Quantity basis 1", "Linked measured roof area");
  await fill(estimate, {
    "Description 1": "Synthetic roof covering",
    "Waste % 1": 10,
  });
  for (const [index, category, description, quantity, rate, unit] of [
    [2, "labour", "Labour", 16, 25, "hour"],
    [3, "plant", "Access plant", 2, 150, "day"],
    [4, "scaffold", "Scaffold", 1, 500, "item"],
    [5, "prelims", "Preliminaries", 1, 100, "item"],
  ]) {
    await estimate
      .getByRole("button", { name: "Add cost line", exact: true })
      .click();
    await choose(estimate, "Cost category " + index, category);
    await choose(estimate, "Unit " + index, unit);
    await fill(estimate, {
      ["Description " + index]: description,
      ["Quantity " + index]: quantity,
      ["Unit rate (£) " + index]: rate,
      ["Rate source " + index]: "Synthetic test rate",
      ["Rate date " + index]: date,
    });
  }
  await fill(estimate, {
    "Contingency %": 10,
    "Sales margin %": 20,
    "VAT %": 20,
  });
  await estimate.getByText("£5,775.00", { exact: true }).waitFor();
  await estimate.getByRole("button", { name: "Save tender option" }).click();
  await page
    .getByRole("row")
    .filter({ hasText: "Option A - synthetic overcladding" })
    .getByRole("cell", { name: "£5,775.00", exact: true })
    .waitFor();
  const second = section("New tender option");
  await fill(second, {
    ...optionDetails("Option B - synthetic local repair"),
    "Description 1": "Synthetic local repair",
    "Quantity 1": 100,
    "Unit rate (£) 1": 10,
    "Rate source 1": "Synthetic test rate",
    "Rate date 1": date,
    "VAT %": 20,
  });
  await second.getByRole("button", { name: "Save tender option" }).click();
  await page
    .getByRole("row")
    .filter({ hasText: "Option B - synthetic local repair" })
    .getByRole("cell", { name: "£1,200.00", exact: true })
    .waitFor();
  await page.reload();
  await page
    .getByRole("row")
    .filter({ hasText: "Option A - synthetic overcladding" })
    .getByRole("cell", { name: "£5,775.00", exact: true })
    .waitFor();
  await page
    .getByRole("row")
    .filter({ hasText: "Option B - synthetic local repair" })
    .waitFor();
  const quote = section("Quotation PDFs");
  await quote
    .getByLabel("Document title", { exact: true })
    .fill("Synthetic quotation for independent review");
  await choose(quote, "Quotation option", "Option A - synthetic overcladding");
  await quote.getByRole("button", { name: "Create quotation draft" }).click();
  const draft = quote.getByRole("link", {
    name: "Download draft PDF",
    exact: true,
  });
  await draft.waitFor();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const workbookPending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download Excel working copy", exact: true }).first().click();
    const workbook = await workbookPending;
    assert.equal(workbook.suggestedFilename(), "jr-roofing-quotation-working-copy.xlsx");
    const workbookBytes = readFileSync(await workbook.path());
    assert.equal(workbookBytes.subarray(0, 4).toString(), "PK\u0003\u0004");
    assert.ok(workbookBytes.includes(Buffer.from("quotation working copy")));
    assert.ok(workbookBytes.includes(Buffer.from("xl/worksheets/sheet1.xml")));
    writeFileSync("artifacts/tender-working-copy.xlsx", workbookBytes);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const downloadPromise = page.waitForEvent("download");
  await draft.click();
  const downloaded = await downloadPromise;
  const bytes = readFileSync(await downloaded.path());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  writeFileSync("artifacts/issue-2-browser-draft.pdf", bytes);
  await page.getByRole("button", { name: "Sign out" }).click();
  await login("survey-reviewer");
  await page.getByRole("button", { name: "Review document for issue" }).click();
  const review = section("Manager review");
  await review
    .getByLabel("Review note and checked limitations")
    .fill(
      "Synthetic reviewer checked PDF, quantities, rate sources, scope and limitations",
    );
  await choose(
    review,
    "Reviewed complete PDF and limitations",
    "Yes - I have reviewed the complete PDF and limitations",
  );
  await review
    .getByRole("button", { name: "Approve exact document snapshot" })
    .click();
  await page
    .getByRole("link", { name: "Download approved PDF", exact: true })
    .waitFor();
  const approvedPromise = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download approved PDF", exact: true })
    .click();
  const approved = await approvedPromise;
  writeFileSync(
    "artifacts/issue-2-browser-approved.pdf",
    readFileSync(await approved.path()),
  );
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ["survey", "materials", "estimating"]) {
      await page.goto(base + "/#" + route);
      await page.locator("main h1").waitFor();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        route + " overflows at " + width,
      );
      if (width === 390)
        await page.screenshot({
          path: `artifacts/issue-2-${route}-mobile.png`,
          fullPage: true,
        });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + "/#estimating");
  await page.screenshot({
    path: "artifacts/issue-2-estimating-desktop.png",
    fullPage: true,
  });
  // Explicit draft-only adoption on the same saved geographic roof revision.
  await page.setViewportSize({width:390,height:900});
  const preliminary=section("New tender option");
  await fill(preliminary,{...optionDetails("Option C - draft footprint only"),"Description 1":"Synthetic horizontal quantity"});
  await choose(preliminary,"Material source 1","Synthetic test roof panel · revision 1");
  await choose(preliminary,"Roof for cost line 1","Main warehouse");
  await choose(preliminary,"Quantity basis 1","Preliminary geographic footprint (draft only)");
  const quantity=preliminary.getByLabel("Quantity 1",{exact:true});
  assert.ok(await quantity.isDisabled());
  assert.ok(Number(await quantity.inputValue())>0);
  assert.notEqual(Number(await quantity.inputValue()),100);
  await preliminary.getByText(/Quotation approval is blocked/).waitFor();
  await fill(preliminary,{"Draft footprint adoption reason 1":"Synthetic draft check only"});
  await preliminary.getByText(/Confirm the current roof revision/).waitFor();
  const consent=preliminary.getByRole("checkbox",{name:"Confirm preliminary footprint for draft use 1"});
  await consent.check();
  await preliminary.getByText(/Takeoff:/).waitFor();
  await choose(preliminary,"Quantity basis 1","Measured quantity");
  assert.equal(await quantity.inputValue(),"");
  await choose(preliminary,"Quantity basis 1","Preliminary geographic footprint (draft only)");
  assert.equal(await consent.isChecked(),false);
  await fill(preliminary,{"Draft footprint adoption reason 1":"Synthetic draft check only"});
  await consent.check();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await preliminary.getByRole("button",{name:"Save tender option"}).click();
  const preliminaryRow=page.getByRole("row").filter({hasText:"Option C - draft footprint only"});
  await preliminaryRow.getByText(/excluded from lowest-price comparison/).waitFor();
  await page.reload();
  await preliminaryRow.waitFor();
  const exportPending=page.waitForEvent("download");
  await preliminaryRow.getByRole("button",{name:"Download Excel working copy"}).click();
  const draftWorkbook=readFileSync(await (await exportPending).path());
  assert.ok(draftWorkbook.includes(Buffer.from("Approximate WGS84 horizontal footprint")));
  assert.ok(draftWorkbook.includes(Buffer.from("Synthetic draft check only")));
  assert.deepEqual(errors, []);
  console.log(
    "PASS: UI creates project, two roofs, defect, GPS photo, annotation revision, material provenance, sourced category takeoff and two reconciled options; reload persists; draft download and independent approval succeed; desktop/tablet/mobile fit; explicit draft-only footprint adoption and export; zero page errors",
  );
} finally {
  if (browser) await browser.close();
  await new Promise((r) => server.close(r));
  store.close();
  rmSync(folder, { recursive: true });
}

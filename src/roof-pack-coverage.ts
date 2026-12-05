/** Smallest safe whole-pack count whose coverage reaches the required area. */
export function roofWholePackCount(areaM2:number,coveragePerPackM2:number):number|null {
 if(!Number.isFinite(areaM2)||areaM2<0||!Number.isFinite(coveragePerPackM2)||coveragePerPackM2<=0)return null;
 if(areaM2===0)return 0;
 let count=Math.max(1,Math.ceil(areaM2/coveragePerPackM2));
 if(!Number.isSafeInteger(count))return null;
 // Verify with multiplication: division can round an exact multiple just above an integer.
 if(count>1&&(count-1)*coveragePerPackM2>=areaM2)count--;
 if(count*coveragePerPackM2<areaM2)count++;
 return Number.isSafeInteger(count)&&Number.isFinite(count*coveragePerPackM2)?count:null;
}

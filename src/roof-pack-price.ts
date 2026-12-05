/** Parse a non-negative GBP price without first rounding a binary decimal. */
export function parseRoofPackPricePence(input:string):number|null {
 const match=/^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
 if(!match)return null;
 const pence=Number(match[1]+(match[2]??'').padEnd(2,'0'));
 return Number.isSafeInteger(pence)?pence:null;
}

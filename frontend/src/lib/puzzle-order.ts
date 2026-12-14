export function choosePuzzle(ids:string[],seen:string[]){
  return ids.find(id=>!seen.includes(id))??seen.find(id=>ids.includes(id));
}

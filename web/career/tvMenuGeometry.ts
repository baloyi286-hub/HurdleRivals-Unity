// Menus have a readable design size in logical pixels. Match the entire menu
// to the real WebView bounds, regardless of the TV's resolution or density.
const DESIGN_WIDTH=960,DESIGN_HEIGHT=540;
export function fitTVMenu(width:number,height:number){
 const w=Math.max(1,width),h=Math.max(1,height);
 const scale=Math.min(w/DESIGN_WIDTH,h/DESIGN_HEIGHT);
 return {width:w/scale,height:h/scale,scale};
}

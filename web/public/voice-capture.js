// Low-latency mono speech framing, independent of the rendering loop.
class HurdleVoiceCapture extends AudioWorkletProcessor {
 constructor(){
  super();this.phase=0;this.sum=0;this.count=0;this.frame=new Uint8Array(640);this.at=0;this.energy=0;
 }
 process(inputs){
  const input=inputs[0]?.[0];if(!input)return true;
  for(const sample of input){
   this.sum+=sample;this.count++;this.phase+=16000;
   if(this.phase<sampleRate)continue;
   this.phase-=sampleRate;
   const value=this.sum/this.count;this.sum=0;this.count=0;
   this.energy+=value*value;
   let x=Math.max(-32768,Math.min(32767,Math.round(value*32768))),sign=x<0?128:0;
   if(x<0)x=-x;x=Math.min(32635,x)+132;
   let exponent=7;for(let mask=16384;exponent>0&&!(x&mask);mask>>=1)exponent--;
   this.frame[this.at++]=(~(sign|(exponent<<4)|((x>>(exponent+3))&15)))&255;
   if(this.at===640){
    this.port.postMessage({frame:this.frame,rms:Math.sqrt(this.energy/640)},[this.frame.buffer]);
    this.frame=new Uint8Array(640);this.at=0;this.energy=0;
   }
  }
  return true;
 }
}
registerProcessor('hurdle-voice-capture',HurdleVoiceCapture);

import wasm from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import simd from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import worklet from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';

export type NoiseMode='off'|'browser'|'voice';
export const voiceAvailable=()=>window.isSecureContext && typeof AudioWorkletNode!=='undefined';
export function noiseMode():NoiseMode {
  if(localStorage.getItem('echo.noiseMode')==='voice' && voiceAvailable())return 'voice';
  return localStorage.getItem('echo.noiseSuppression')==='false'?'off':'browser';
}
export class VoiceFilter {
  name='ECHO RNNoise';
  processedTrack?:MediaStreamTrack;
  private release?:()=>void;
  async init({track}:{track:MediaStreamTrack}){
    const ctx=new AudioContext({sampleRate:48000});
    try{
      const {loadRnnoise,RnnoiseWorkletNode}=await import('@sapphi-red/web-noise-suppressor');
      const [wasmBinary]=await Promise.all([loadRnnoise({url:wasm,simdUrl:simd}),ctx.audioWorklet.addModule(worklet),ctx.resume()]);
      const input=ctx.createMediaStreamSource(new MediaStream([track]));
      const filter=new RnnoiseWorkletNode(ctx,{maxChannels:1,wasmBinary});
      filter.channelCount=1;
      filter.channelCountMode='explicit';
      const out=ctx.createMediaStreamDestination();
      out.channelCount=1;
      input.connect(filter).connect(out);
      this.processedTrack=out.stream.getAudioTracks()[0];
      this.release=()=>{input.disconnect();filter.disconnect();filter.destroy();void ctx.close()};
    }catch(error){void ctx.close();throw error}
  }
  async destroy(){this.processedTrack?.stop();this.processedTrack=undefined;this.release?.();this.release=undefined}
  async restart(opts:{track:MediaStreamTrack}){await this.destroy();await this.init(opts)}
}
import {Track,type LocalParticipant} from 'livekit-client';
export async function microphone(local:LocalParticipant,enabled:boolean){
  await local.setMicrophoneEnabled(enabled);
  const track=local.getTrackPublication(Track.Source.Microphone)?.audioTrack;
  if(enabled&&track&&noiseMode()==='voice'&&!track.getProcessor()){
    try{await track.setProcessor(new VoiceFilter())}
    catch(e){await local.setMicrophoneEnabled(false);throw e}
  }
}

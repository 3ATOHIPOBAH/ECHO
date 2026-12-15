import { microphoneDefaults } from '../../services/livekit';
import { useEffect, useRef, useState } from 'react';

interface Props {
  onClose: () => void;
  cameraId?: string;
  microphoneId?: string;
}

export function DeviceTest({ onClose, cameraId, microphoneId }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef<MediaStream>();
  const microphone = useRef<MediaStream>();
  const recorder = useRef<MediaRecorder>();
  const timer = useRef<number>();
  const recordingUrl = useRef<string>();
  const mounted = useRef(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [recording, setRecording] = useState(false);
  const [audio, setAudio] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(timer.current);
      camera.current?.getTracks().forEach(track => track.stop());
      microphone.current?.getTracks().forEach(track => track.stop());
      if (recorder.current?.state === 'recording') recorder.current.stop();
      if (recordingUrl.current) URL.revokeObjectURL(recordingUrl.current);
    };
  }, []);

  async function toggleCamera() {
    setError('');
    if (camera.current) {
      camera.current.getTracks().forEach(track => track.stop());
      camera.current = undefined;
      if (video.current) video.current.srcObject = null;
      setCameraOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: cameraId && cameraId !== 'default' ? { deviceId: { exact: cameraId } } : true,
      });
      if (!mounted.current || !video.current || camera.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      camera.current = stream;
      video.current.srcObject = stream;
      setCameraOn(true);
    } catch (reason) {
      if (mounted.current) setError(reason instanceof Error ? reason.message : 'Камера недоступна');
    }
  }

  async function testMicrophone() {
    setRecording(true);
    setError('');
    setAudio('');
    if (recordingUrl.current) URL.revokeObjectURL(recordingUrl.current);
    recordingUrl.current = undefined;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {...microphoneDefaults(), deviceId: microphoneId && microphoneId !== 'default' ? {exact: microphoneId} : undefined},
      });
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      microphone.current = stream;
      const test = new MediaRecorder(stream);
      recorder.current = test;
      const chunks: Blob[] = [];
      test.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      test.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        if (!mounted.current) return;
        setRecording(false);
        if (!chunks.length) {
          setError('Микрофон не записал звук');
          return;
        }
        recordingUrl.current = URL.createObjectURL(new Blob(chunks, { type: test.mimeType }));
        setAudio(recordingUrl.current);
      };
      test.onerror = () => {
        stream.getTracks().forEach(track => track.stop());
        if (mounted.current) {
          setRecording(false);
          setError('Не удалось записать звук');
        }
      };
      test.start();
      timer.current = window.setTimeout(() => {
        if (test.state === 'recording') test.stop();
      }, 4000);
    } catch (reason) {
      microphone.current?.getTracks().forEach(track => track.stop());
      if (mounted.current) {
        setRecording(false);
        setError(reason instanceof Error ? reason.message : 'Микрофон недоступен');
      }
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Проверка устройств"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 text-white">
      <section className="max-h-full w-full max-w-xl space-y-4 overflow-auto rounded-xl bg-[#1A1D23] p-5">
        <header className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Проверка устройств</h2>
          <button type="button" onClick={onClose}>Закрыть</button>
        </header>
        <video ref={video} hidden={!cameraOn} autoPlay muted playsInline
          className="aspect-video w-full rounded-lg bg-black object-contain" />
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => void toggleCamera()}>
            {cameraOn ? 'Выключить предпросмотр' : 'Предпросмотр камеры'}
          </button>
          <button type="button" disabled={recording} onClick={() => void testMicrophone()}>
            {recording ? 'Запись… говорите' : 'Записать 4 секунды'}
          </button>
        </div>
        {audio && <audio src={audio} controls className="max-w-full" aria-label="Запись микрофона" />}
        {error && <p role="alert" className="text-red-300">{error}</p>}
      </section>
    </div>
  );
}

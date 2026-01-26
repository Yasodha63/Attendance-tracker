import { useState, useRef, useEffect } from 'react';
import * as faceapi from 'face-api.js';
import { calculateEAR } from '../utils/blinkEAR';
import toast from 'react-hot-toast';

interface BlinkFaceCaptureProps {
  onComplete: (descriptor: Float32Array) => void;
  enrolledDescriptor?: Float32Array;
  minBlinks?: number;
}

export default function BlinkFaceCapture({
  onComplete,
  enrolledDescriptor,
  minBlinks = 2
}: BlinkFaceCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [status, setStatus] = useState<string>('Initializing...');
  const [blinkCount, setBlinkCount] = useState(0);
  const [faceDetected, setFaceDetected] = useState(false);
  const [ear, setEar] = useState<number>(0);
  const [attempt, setAttempt] = useState(1);
  const detectionIntervalRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Blink state machine (more reliable than counting transitions in a sliding window)
  const blinksRef = useRef(0);
  const isClosedRef = useRef(false);
  const closedFramesRef = useRef(0);
  const earHistoryRef = useRef<number[]>([]); // Track EAR history for adaptive threshold

  // Tunables
  const MIN_CLOSED_FRAMES = 1; // Reduced to catch fast blinks
  const HISTORY_SIZE = 20; // Keep last 20 EAR values for baseline calculation
  const ATTEMPT_WINDOW_MS = 6500; // one attempt lasts ~6.5s
  const MAX_ATTEMPTS = 4; // "3 to 4 tries"
  const attemptStartMsRef = useRef<number>(Date.now());

  // Load face-api.js models
  useEffect(() => {
    const loadModels = async () => {
      try {
        console.log('Loading face-api.js models from /models...');
        const MODEL_URL = '/models';
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
        ]);
        console.log('All models loaded successfully');
        setModelsLoaded(true);
        setStatus('Models loaded. Starting camera...');
      } catch (error) {
        console.error('Error loading models:', error);
        console.error('Full error:', JSON.stringify(error, null, 2));
        toast.error('Failed to load face detection models: ' + (error instanceof Error ? error.message : String(error)));
        setStatus('Error loading models: ' + (error instanceof Error ? error.message : 'Unknown error'));
      }
    };

    loadModels();
  }, []);

  // Start camera and detection
  useEffect(() => {
    if (!modelsLoaded) return;

    const startCamera = async () => {
      try {
        console.log('Requesting camera access...');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: 640,
            height: 480,
            facingMode: 'user'
          }
        });
        console.log('Camera access granted, stream:', stream);

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          streamRef.current = stream;
          await videoRef.current.play();
          console.log('Video playback started');
          setStatus('Camera ready. Look at the camera...');
          setIsDetecting(true);
        }
      } catch (error) {
        console.error('Error accessing camera:', error);
        console.error('Camera error details:', JSON.stringify(error, null, 2));
        const errorMsg = error instanceof Error ? error.message : String(error);
        toast.error('Camera access denied: ' + errorMsg);
        setStatus('Camera error: ' + errorMsg);
      }
    };

    startCamera();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      if (detectionIntervalRef.current) {
        clearInterval(detectionIntervalRef.current);
      }
    };
  }, [modelsLoaded]);

  // Face detection loop
  useEffect(() => {
    if (!isDetecting || !videoRef.current || !canvasRef.current) return;

    const detectFace = async () => {
      const video = videoRef.current!;
      const canvas = canvasRef.current!;
      const ctx = canvas.getContext('2d');

      if (!ctx || video.readyState !== video.HAVE_ENOUGH_DATA) return;

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      // Apply gamma correction for low light
      ctx.filter = 'brightness(1.2) contrast(1.1)';
      ctx.drawImage(video, 0, 0);

      const displaySize = { width: video.videoWidth, height: video.videoHeight };
      faceapi.matchDimensions(canvas, displaySize);

      try {
        const detection = await faceapi
          .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
          .withFaceLandmarks()
          .withFaceDescriptor();

        if (detection) {
          setFaceDetected(true);
          const landmarks = detection.landmarks;
          
          // Calculate EAR for left and right eyes
          const leftEye = landmarks.getLeftEye();
          const rightEye = landmarks.getRightEye();
          
          const leftEAR = calculateEAR(leftEye);
          const rightEAR = calculateEAR(rightEye);
          const avgEAR = (leftEAR + rightEAR) / 2;
          setEar(avgEAR);

          // Update EAR history for adaptive threshold
          earHistoryRef.current.push(avgEAR);
          if (earHistoryRef.current.length > HISTORY_SIZE) {
            earHistoryRef.current.shift();
          }

          // Calculate adaptive threshold: 75% of baseline (average of highest values)
          let adaptiveThreshold = 0.23; // Default fallback
          let recentAverage = avgEAR;
          if (earHistoryRef.current.length >= 5) {
            const sorted = [...earHistoryRef.current].sort((a, b) => b - a);
            const topHalf = sorted.slice(0, Math.floor(sorted.length * 0.6));
            const baseline = topHalf.reduce((a, b) => a + b, 0) / topHalf.length;
            // Threshold is 25% drop from baseline, but minimum 0.20
            adaptiveThreshold = Math.max(baseline * 0.75, 0.20);
            // Recent average for relative drop detection
            recentAverage = earHistoryRef.current.slice(-5).reduce((a, b) => a + b, 0) / Math.min(5, earHistoryRef.current.length);
          }

          // Blink detection: Use adaptive threshold OR relative drop (easier to trigger on partial blinks)
          const relativeDrop = avgEAR < (recentAverage * 0.92);
          const isClosedNow = avgEAR < adaptiveThreshold || relativeDrop;
          if (isClosedNow) {
            closedFramesRef.current += 1;
            isClosedRef.current = true;
          } else {
            // If we were closed and stayed closed long enough, count blink on reopening
            if (isClosedRef.current && closedFramesRef.current >= MIN_CLOSED_FRAMES) {
              blinksRef.current += 1;
              setBlinkCount(blinksRef.current);
            }
            isClosedRef.current = false;
            closedFramesRef.current = 0;
          }

          // Draw face detection
          const resizedDetection = faceapi.resizeResults(detection, displaySize);
          faceapi.draw.drawDetections(canvas, resizedDetection);
          faceapi.draw.drawFaceLandmarks(canvas, resizedDetection);

          // Check if we have enough blinks
          if (blinksRef.current >= minBlinks) {
            // Verify face match if enrolled descriptor exists
            if (enrolledDescriptor) {
              const descriptor = detection.descriptor;
              const distance = faceapi.euclideanDistance(descriptor, enrolledDescriptor);
              const similarity = 1 - distance;

              if (similarity < 0.6) {
                setStatus(`Face match: ${(similarity * 100).toFixed(1)}% (need 60%)`);
                return;
              }
              
              setStatus(`Face match: ${(similarity * 100).toFixed(1)}% ✓`);
            }

            setStatus('Blink detected ✓ Live verification complete');
            
            // Wait a moment, then complete
            setTimeout(() => {
              onComplete(detection.descriptor);
              setIsDetecting(false);
            }, 500);
          } else {
            setStatus(`Blink ${blinksRef.current}/${minBlinks} times`);
          }

          // Attempt window handling (prevents users from blinking for minutes)
          const nowMs = Date.now();
          if (nowMs - attemptStartMsRef.current > ATTEMPT_WINDOW_MS && blinksRef.current < minBlinks) {
            if (attempt >= MAX_ATTEMPTS) {
              setStatus('Blink not detected reliably. Try brighter light / move closer.');
              toast.error('Blink not detected. Try brighter light / move closer.');
              setIsDetecting(false);
              return;
            }
            // Reset for next attempt
            setAttempt((a) => a + 1);
            attemptStartMsRef.current = nowMs;
            blinksRef.current = 0;
            setBlinkCount(0);
            isClosedRef.current = false;
            closedFramesRef.current = 0;
            earHistoryRef.current = [];
            toast('Try again: blink once slowly', { icon: '👁️' });
          }
        } else {
          setFaceDetected(false);
          setStatus('No face detected. Please look at the camera.');
          setEar(0);
        }
      } catch (error) {
        console.error('Detection error:', error);
      }
    };

    detectionIntervalRef.current = window.setInterval(detectFace, 50); // ~20fps

    return () => {
      if (detectionIntervalRef.current) {
        clearInterval(detectionIntervalRef.current);
      }
    };
  }, [isDetecting, enrolledDescriptor, minBlinks, onComplete]);

  return (
    <div className="w-full">
      <div className="relative bg-black rounded-lg overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-auto"
          style={{ transform: 'scaleX(-1)' }}
        />
        <canvas
          ref={canvasRef}
          className="absolute top-0 left-0 w-full h-full pointer-events-none"
          style={{ transform: 'scaleX(-1)' }}
        />
      </div>
      
      <div className="mt-4 p-4 bg-blue-50 rounded-lg">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-semibold text-blue-900">Face & Blink Detection</h3>
          {blinkCount >= minBlinks && faceDetected && (
            <span className="text-2xl">✓</span>
          )}
        </div>
        
        <p className="text-sm text-blue-800 mb-2">{status}</p>
        
        <div className="flex items-center gap-4 text-xs flex-wrap">
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${faceDetected ? 'bg-green-500' : 'bg-gray-300'}`} />
            <span>Face: {faceDetected ? 'Detected' : 'Not detected'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <span>Blinks: {blinkCount}/{minBlinks}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <span className="font-mono">EAR: {ear ? ear.toFixed(3) : '—'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-slate-500" />
            <span>Try: {attempt}/{MAX_ATTEMPTS}</span>
          </div>
        </div>
        {earHistoryRef.current.length >= 5 && (
          <div className="mt-2 pt-2 border-t border-blue-200 text-[10px] text-blue-600">
            💡 Blink threshold: {(earHistoryRef.current.length >= 5 
              ? Math.max(
                  [...earHistoryRef.current].sort((a, b) => b - a).slice(0, Math.floor(earHistoryRef.current.length * 0.6))
                    .reduce((a, b) => a + b, 0) / Math.floor(earHistoryRef.current.length * 0.6) * 0.75,
                  0.20
                )
              : 0.23
            ).toFixed(3)} (blink when EAR drops below this)
          </div>
        )}
      </div>
    </div>
  );
}

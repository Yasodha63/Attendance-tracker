import { useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { createWorker } from 'tesseract.js';
import { checkForgery, extractSignature, compareSignatures } from '../utils/forgeryCheck';
import toast from 'react-hot-toast';

interface ODUploaderProps {
  studentId: string;
  enrolledSignatureUrl?: string;
  onComplete: (data: { name: string; date: string; reason: string; imageUrl: string }) => void;
}

export default function ODUploader({ studentId, enrolledSignatureUrl, onComplete }: ODUploaderProps) {
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [extractedData, setExtractedData] = useState<{ name: string; date: string; reason: string } | null>(null);
  const [forgeryResult, setForgeryResult] = useState<{ isForged: boolean; confidence: number } | null>(null);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg']
    },
    maxFiles: 1,
    onDrop: async (acceptedFiles) => {
      if (acceptedFiles.length === 0) return;

      const file = acceptedFiles[0];
      const imageUrl = URL.createObjectURL(file);
      setUploadedImage(imageUrl);
      setIsProcessing(true);

      try {
        // Load image
        const img = new Image();
        img.src = imageUrl;
        await new Promise((resolve) => {
          img.onload = resolve;
        });

        // Create canvas for processing
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas context not available');

        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

        // Check for forgery
        const forgeryCheck = await checkForgery(imageData);
        setForgeryResult({
          isForged: forgeryCheck.isForged,
          confidence: forgeryCheck.confidence
        });

        if (forgeryCheck.isForged) {
          toast.error('Document may be forged. Low image quality detected.');
          setIsProcessing(false);
          return;
        }

        // OCR extraction
        toast.loading('Extracting text from document...', { id: 'ocr' });
        const worker = await createWorker('eng');
        const { data: { text } } = await worker.recognize(imageUrl);
        await worker.terminate();
        toast.dismiss('ocr');

        // Simple extraction logic (adjust based on your OD form format)
        const lines = text.split('\n').filter(line => line.trim().length > 0);
        
        let name = '';
        let date = '';
        let reason = '';

        // Extract name (usually first line or after "Name:")
        for (const line of lines) {
          if (line.toLowerCase().includes('name') || name === '') {
            const nameMatch = line.match(/name[:\s]+(.+)/i) || line.match(/([A-Z][a-z]+\s+[A-Z][a-z]+)/);
            if (nameMatch) {
              name = nameMatch[1]?.trim() || nameMatch[1]?.trim() || '';
            }
            if (!name) name = line.trim();
          }
        }

        // Extract date
        const dateRegex = /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/g;
        for (const line of lines) {
          const match = line.match(dateRegex);
          if (match) {
            date = match[0];
            break;
          }
        }

        // Extract reason (usually after "Reason:" or in longer paragraphs)
        let reasonStarted = false;
        for (const line of lines) {
          if (line.toLowerCase().includes('reason')) {
            reasonStarted = true;
            const reasonMatch = line.match(/reason[:\s]+(.+)/i);
            if (reasonMatch) {
              reason = reasonMatch[1].trim();
              break;
            }
            continue;
          }
          if (reasonStarted && line.length > 10) {
            reason = line.trim();
            break;
          }
        }

        setExtractedData({ name, date, reason });

        // Signature verification (if enrolled signature exists)
        if (enrolledSignatureUrl) {
          try {
            toast.loading('Verifying signature...', { id: 'signature' });
            const odSignature = await extractSignature(img);
            
            const enrolledImg = new Image();
            enrolledImg.crossOrigin = 'anonymous';
            enrolledImg.src = enrolledSignatureUrl;
            await new Promise((resolve, reject) => {
              enrolledImg.onload = resolve;
              enrolledImg.onerror = reject;
            });
            
            const enrolledSignature = await extractSignature(enrolledImg);
            const signatureSimilarity = await compareSignatures(odSignature, enrolledSignature);
            toast.dismiss('signature');

            if (signatureSimilarity < 0.7) {
              toast.error(`Signature mismatch: ${(signatureSimilarity * 100).toFixed(1)}% similarity`);
              setIsProcessing(false);
              return;
            } else {
              toast.success(`Signature verified: ${(signatureSimilarity * 100).toFixed(1)}% match`);
            }
          } catch (error) {
            console.error('Signature verification error:', error);
            toast.error('Could not verify signature');
          }
        }

        toast.success('OD form processed successfully');
        
        // Convert image to base64 for storage
        const base64 = canvas.toDataURL('image/jpeg', 0.8);

        onComplete({
          name,
          date,
          reason,
          imageUrl: base64
        });

      } catch (error) {
        console.error('Processing error:', error);
        toast.error('Failed to process OD form');
      } finally {
        setIsProcessing(false);
      }
    }
  });

  return (
    <div className="w-full">
      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Upload OD Form (Image)
        </label>
        
        <div
          {...getRootProps()}
          className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
            isDragActive
              ? 'border-blue-500 bg-blue-50'
              : 'border-gray-300 bg-gray-50 hover:border-gray-400'
          }`}
        >
          <input {...getInputProps()} />
          {uploadedImage ? (
            <div className="space-y-4">
              <img
                src={uploadedImage}
                alt="Uploaded OD form"
                className="max-w-full max-h-64 mx-auto rounded"
              />
              {isProcessing && (
                <p className="text-sm text-blue-600">Processing...</p>
              )}
            </div>
          ) : (
            <div>
              <p className="text-gray-600">
                {isDragActive
                  ? 'Drop the image here'
                  : 'Drag & drop OD form image here, or click to select'}
              </p>
              <p className="text-xs text-gray-500 mt-2">
                Supports PNG, JPG, JPEG
              </p>
            </div>
          )}
        </div>
      </div>

      {extractedData && (
        <div className="mt-4 p-4 bg-green-50 rounded-lg border border-green-200">
          <h4 className="font-semibold text-green-900 mb-2">Extracted Data</h4>
          <div className="space-y-1 text-sm">
            <p><span className="font-medium">Name:</span> {extractedData.name || 'Not found'}</p>
            <p><span className="font-medium">Date:</span> {extractedData.date || 'Not found'}</p>
            <p><span className="font-medium">Reason:</span> {extractedData.reason || 'Not found'}</p>
          </div>
        </div>
      )}

      {forgeryResult && (
        <div className={`mt-4 p-4 rounded-lg border ${
          forgeryResult.isForged
            ? 'bg-red-50 border-red-200'
            : 'bg-green-50 border-green-200'
        }`}>
          <p className={`text-sm font-medium ${
            forgeryResult.isForged ? 'text-red-900' : 'text-green-900'
          }`}>
            Document Authenticity: {forgeryResult.isForged ? 'Suspicious' : 'Verified'}
          </p>
          <p className="text-xs mt-1">
            Confidence: {(forgeryResult.confidence * 100).toFixed(1)}%
          </p>
        </div>
      )}
    </div>
  );
}

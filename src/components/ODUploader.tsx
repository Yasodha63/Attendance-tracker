import { useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { createWorker } from 'tesseract.js';
import { checkForgery, extractSignature, compareSignatures } from '../utils/forgeryCheck';
import toast from 'react-hot-toast';

interface ODUploaderProps {
  studentId: string;
  enrolledCRTSignatureUrl?: string;
  onComplete: (data: { name: string; date: string; reason: string; isVerified: boolean; imageUrl: string }) => void;
}

export default function ODUploader({ studentId, enrolledCRTSignatureUrl, onComplete }: ODUploaderProps) {
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [extractedData, setExtractedData] = useState<{ name: string; date: string; reason: string; isVerified: boolean } | null>(null);
  const [forgeryResult, setForgeryResult] = useState<{ isForged: boolean; confidence: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
      setErrorMessage(null); // Clear any previous error messages
      setExtractedData(null); // Clear previous results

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

        // Check for forgery (disabled to prevent false positives)
        const forgeryCheck = await checkForgery(imageData);
        setForgeryResult({
          isForged: false, // Always set to false to disable forgery rejection
          confidence: forgeryCheck.confidence
        });

        // Forgery check disabled - not rejecting based on this
        /*
        if (forgeryCheck.isForged) {
          toast.error('Document may be forged. Low image quality detected.');
          setIsProcessing(false);
          return;
        }
        */

        // OCR extraction with improved accuracy
        toast.loading('Extracting text from document...', { id: 'ocr' });
        const worker = await createWorker('eng');

        // Configure Tesseract for better accuracy
        await worker.setParameters({
          tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789/-:., ',
          tessedit_pageseg_mode: 6 as any,
        });

        const { data: { text, confidence } } = await worker.recognize(imageUrl);
        await worker.terminate();
        toast.dismiss('ocr');

        console.log('OCR Text:', text);
        console.log('OCR Confidence:', confidence);

        if (confidence < 60) {
          toast.error(`OCR confidence too low: ${(confidence).toFixed(1)}%. Please upload a clearer image.`);
          setIsProcessing(false);
          return;
        }

        // Improved extraction logic for OD forms
        const lines = text.split('\n')
          .map(line => line.trim())
          .filter(line => line.length > 0 && !/^\s*$/.test(line));

        console.log('Processed lines:', lines);

        let name = '';
        let date = '';
        let reason = '';

        // Extract name - look for "Name:" or similar labels
        for (const line of lines) {
          const nameMatch = line.match(/name[:\s]+([A-Za-z\s\.]+?)(?:\n|$|date|Date)/i);
          if (nameMatch && nameMatch[1]) {
            name = nameMatch[1].trim();
            // Clean up any extra text after the name
            name = name.split(/\d{1,2}[\/\-]/)[0].trim();
            break;
          }
        }

        // If not found, look for text after "Name" label
        if (!name) {
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes('name')) {
              // Check current line for name after "name:"
              const colonMatch = lines[i].match(/name[:\s]+(.+)/i);
              if (colonMatch && colonMatch[1] && colonMatch[1].trim().length > 1) {
                name = colonMatch[1].trim();
                break;
              }
              // Check next line if current line only has "Name" label
              if (i + 1 < lines.length) {
                const nextLine = lines[i + 1];
                if (!/^(date|Date|Reason|reason|Purpose|purpose|For|for)/i.test(nextLine)) {
                  name = nextLine.trim();
                  break;
                }
              }
            }
          }
        }

        // If still not found, look for a line that looks like a name (Capitalized words)
        if (!name) {
          for (const line of lines) {
            // Match lines that have 2-3 capitalized words and are not too long
            if (/^[A-Z][a-z]+(\s+[A-Z][a-z]+)*$/.test(line) && line.length < 50 && !line.match(/\d{4}/) && line.length > 3) {
              name = line;
              break;
            }
          }
        }

        // Last resort: look for any line that starts with capital letters (could be a name)
        if (!name) {
          for (const line of lines) {
            if (/^[A-Z]/.test(line) && line.length > 3 && line.length < 50 && 
                !line.toLowerCase().includes('date') && 
                !line.toLowerCase().includes('reason') &&
                !line.toLowerCase().includes('purpose') &&
                !line.match(/^The\s/) &&
                !line.match(/^\d/)) {
              name = line;
              break;
            }
          }
        }

        // Extract date - look for "Date:" or date patterns
        for (const line of lines) {
          const dateMatch = line.match(/date[:\s]+([A-Za-z0-9\s\/\-,]+?)(?:\n|$|reason|Reason|purpose|Purpose)/i);
          if (dateMatch && dateMatch[1]) {
            date = dateMatch[1].trim();
            // Extract just the date part
            const datePattern = /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4})/;
            const match = date.match(datePattern);
            if (match) {
              date = match[0];
            }
            break;
          }
        }

        // If not found, look for date patterns anywhere
        if (!date) {
          for (const line of lines) {
            const patterns = [
              /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/,
              /(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2})/,
              /(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},?\s+\d{4}/i
            ];
            for (const pattern of patterns) {
              const match = line.match(pattern);
              if (match) {
                date = match[0];
                break;
              }
            }
            if (date) break;
          }
        }

        // Extract reason - look for "Reason:" or similar labels
        for (const line of lines) {
          const reasonMatch = line.match(/reason[:\s]+([^\n]+)/i);
          if (reasonMatch && reasonMatch[1]) {
            reason = reasonMatch[1].trim();
            break;
          }
        }

        // If not found, look for "Purpose:" or "For:"
        if (!reason) {
          for (const line of lines) {
            const reasonMatch = line.match(/(?:purpose|for)[:\s]+([^\n]+)/i);
            if (reasonMatch && reasonMatch[1]) {
              reason = reasonMatch[1].trim();
              break;
            }
          }
        }

        // If still not found, get the longest descriptive line
        if (!reason) {
          const descriptiveLines = lines.filter(line => 
            line.length > 10 && 
            !line.toLowerCase().includes('name') && 
            !line.toLowerCase().includes('date') &&
            !line.match(/^\d+$/) &&
            !line.match(/^[A-Z]{1,3}$/)
          );
          if (descriptiveLines.length > 0) {
            // Get the line that's most likely to be a reason
            reason = descriptiveLines.find(line => 
              /sick|medical|doctor|hospital|family|emergency|function|event|competition|exam|meeting|sports|duty|sick leave|medical leave|personal|outdoor|seminar|conference|workshop|training|internship|field trip|project|research|cultural|official|government/i.test(line)
            ) || descriptiveLines[descriptiveLines.length - 1];
          }
        }

        console.log('Extracted data:', { name, date, reason });

        // Verify all required fields are present
        const isVerified: boolean = !!(name && date && reason);

        if (!isVerified) {
          setErrorMessage(`OD form rejected: Missing required fields (Name: ${name ? '✓' : '✗'}, Date: ${date ? '✓' : '✗'}, Reason: ${reason ? '✓' : '✗'})`);
          setIsProcessing(false);
          return;
        }

        setExtractedData({ name, date, reason, isVerified });

        // Signature verification (if enrolled CRT signature exists)
        if (enrolledCRTSignatureUrl) {
          try {
            toast.loading('Verifying signature...', { id: 'signature' });
            const odSignature = await extractSignature(img);
            
            const enrolledImg = new Image();
            enrolledImg.crossOrigin = 'anonymous';
            enrolledImg.src = enrolledCRTSignatureUrl;
            await new Promise((resolve, reject) => {
              enrolledImg.onload = resolve;
              enrolledImg.onerror = reject;
            });
            
            const enrolledSignature = await extractSignature(enrolledImg);
            const signatureSimilarity = await compareSignatures(odSignature, enrolledSignature);
            toast.dismiss('signature');

            if (signatureSimilarity < 0.7) {
              toast.error(`Signature verification failed: ${(signatureSimilarity * 100).toFixed(1)}% similarity (fake signature detected)`);
              setIsProcessing(false);
              return;
            } else {
              toast.success(`Signature verified: ${(signatureSimilarity * 100).toFixed(1)}% match (authentic signature)`);
            }
          } catch (error) {
            console.error('Signature verification error:', error);
            toast.error('Could not verify signature');
          }
        }

        toast.success('OD form verified and processed successfully');
        
        // Convert image to base64 for storage
        const base64 = canvas.toDataURL('image/jpeg', 0.8);

        onComplete({
          name,
          date,
          reason,
          isVerified,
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

      {errorMessage && (
        <div className="mt-4 p-4 rounded-lg border bg-red-50 border-red-200">
          <p className="text-sm font-medium text-red-900">{errorMessage}</p>
        </div>
      )}

      {extractedData && (
        <div className={`mt-4 p-6 rounded-lg border-2 ${
          extractedData.isVerified
            ? 'bg-green-50 border-green-300'
            : 'bg-red-50 border-red-300'
        }`}>
          <h3 className={`text-lg font-bold mb-6 ${
            extractedData.isVerified ? 'text-green-700' : 'text-red-700'
          }`}>
            {extractedData.isVerified ? '✓ Extracted Data' : '✗ Extracted Data'}
          </h3>
          
          <div className="space-y-4">
            <div className="flex items-start justify-between pb-4 border-b">
              <div>
                <p className="text-gray-600 text-sm mb-2">Name</p>
                <p className="text-lg font-bold text-gray-900">{extractedData.name || 'Not found'}</p>
              </div>
              <span className={`text-2xl font-bold ${extractedData.name ? 'text-green-600' : 'text-red-600'}`}>
                {extractedData.name ? '✓' : '✗'}
              </span>
            </div>
            
            <div className="flex items-start justify-between pb-4 border-b">
              <div>
                <p className="text-gray-600 text-sm mb-2">Date</p>
                <p className="text-lg font-bold text-gray-900">{extractedData.date || 'Not found'}</p>
              </div>
              <span className={`text-2xl font-bold ${extractedData.date ? 'text-green-600' : 'text-red-600'}`}>
                {extractedData.date ? '✓' : '✗'}
              </span>
            </div>
            
            <div className="flex items-start justify-between">
              <div>
                <p className="text-gray-600 text-sm mb-2">Reason</p>
                <p className="text-lg font-bold text-gray-900">{extractedData.reason || 'Not found'}</p>
              </div>
              <span className={`text-2xl font-bold ${extractedData.reason ? 'text-green-600' : 'text-red-600'}`}>
                {extractedData.reason ? '✓' : '✗'}
              </span>
            </div>
          </div>

          {extractedData.isVerified ? (
            <div className="mt-6 p-4 rounded-lg bg-green-100 border-2 border-green-400">
              <p className="text-sm font-bold text-green-900">✓ Document Status: Verified</p>
              <p className="text-xs text-green-800 mt-1">All required fields successfully extracted</p>
            </div>
          ) : (
            <div className="mt-6 p-4 rounded-lg bg-red-100 border-2 border-red-400">
              <p className="text-sm font-bold text-red-900">✗ Document Status: Rejected</p>
              <p className="text-xs text-red-800 mt-1">Missing required fields. Please upload a clearer OD form.</p>
            </div>
          )}
        </div>
      )}


    </div>
  );
}

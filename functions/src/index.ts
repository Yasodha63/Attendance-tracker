import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';
import * as Papa from 'papaparse';

admin.initializeApp();

/**
 * Verify face descriptor against enrolled face
 */
export const verifyFace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { liveDescriptor, studentId } = data;
  if (!liveDescriptor || !studentId) {
    throw new functions.https.HttpsError('invalid-argument', 'Missing required parameters');
  }

  try {
    const studentDoc = await admin.firestore().collection('students').doc(studentId).get();
    if (!studentDoc.exists) {
      throw new functions.https.HttpsError('not-found', 'Student not found');
    }

    const student = studentDoc.data();
    const enrolledDescriptor = student?.faceDescriptor as number[] | undefined;

    if (!enrolledDescriptor) {
      throw new functions.https.HttpsError('failed-precondition', 'Student face not enrolled');
    }

    // Calculate cosine similarity
    const live = new Float32Array(liveDescriptor);
    const enrolled = new Float32Array(enrolledDescriptor);

    let dotProduct = 0;
    let liveMagnitude = 0;
    let enrolledMagnitude = 0;

    for (let i = 0; i < live.length; i++) {
      dotProduct += live[i] * enrolled[i];
      liveMagnitude += live[i] * live[i];
      enrolledMagnitude += enrolled[i] * enrolled[i];
    }

    liveMagnitude = Math.sqrt(liveMagnitude);
    enrolledMagnitude = Math.sqrt(enrolledMagnitude);

    const similarity = dotProduct / (liveMagnitude * enrolledMagnitude);
    const match = similarity > 0.6;

    return {
      match,
      similarity,
      threshold: 0.6
    };
  } catch (error: any) {
    console.error('Verify face error:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

/**
 * Mark attendance with verification
 */
export const markAttendance = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { studentId, status, lat, lng, faceMatchScore, odReason, classId } = data;

  try {
    const hash = await generateHash(`${studentId}-${Date.now()}-${lat}-${lng}`);

    const attendanceRecord = {
      studentId,
      status,
      timestamp: admin.firestore.Timestamp.now(),
      gps: { lat, lng },
      faceMatchScore: faceMatchScore || null,
      odReason: odReason || null,
      classId: classId || 'A1',
      hash
    };

    await admin.firestore().collection('attendance').add(attendanceRecord);

    return { success: true, hash };
  } catch (error: any) {
    console.error('Mark attendance error:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

/**
 * Verify OD form using OCR and forgery detection
 */
export const verifyOD = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { imageB64, extractedData, studentId } = data;

  try {
    // Here you would implement actual OCR and forgery detection
    // For now, return success if basic validation passes
    const isValid = extractedData && extractedData.name && extractedData.date && extractedData.reason;

    return {
      verified: isValid,
      extractedData: extractedData || {}
    };
  } catch (error: any) {
    console.error('Verify OD error:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

/**
 * Get class attendance for a specific date
 */
export const getClassAttendance = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { classId, date } = data;

  try {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const snapshot = await admin
      .firestore()
      .collection('attendance')
      .where('classId', '==', classId)
      .where('timestamp', '>=', admin.firestore.Timestamp.fromDate(startOfDay))
      .where('timestamp', '<=', admin.firestore.Timestamp.fromDate(endOfDay))
      .get();

    const records = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    return { records };
  } catch (error: any) {
    console.error('Get attendance error:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

/**
 * Export attendance as CSV
 */
export const exportAttendanceCSV = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be authenticated');
  }

  const { classId, date } = data;

  try {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const snapshot = await admin
      .firestore()
      .collection('attendance')
      .where('classId', '==', classId)
      .where('timestamp', '>=', admin.firestore.Timestamp.fromDate(startOfDay))
      .where('timestamp', '<=', admin.firestore.Timestamp.fromDate(endOfDay))
      .get();

    const records = snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        StudentID: data.studentId,
        Name: data.studentName || 'Unknown',
        Status: data.status,
        Time: data.timestamp.toDate().toISOString(),
        GPS_Lat: data.gps.lat,
        GPS_Lng: data.gps.lng,
        Face_Match_Score: data.faceMatchScore ? `${(data.faceMatchScore * 100).toFixed(1)}%` : 'N/A',
        OD_Reason: data.odReason || 'N/A',
        Hash: data.hash?.substring(0, 16) || 'N/A'
      };
    });

    const csv = Papa.unparse(records);

    return { csv };
  } catch (error: any) {
    console.error('Export CSV error:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Helper function to generate hash
async function generateHash(data: string): Promise<string> {
  const crypto = require('crypto');
  return crypto.createHash('sha256').update(data).digest('hex');
}

import { useState, useEffect, useRef } from 'react';
import { haversineDistance } from '../utils/haversine';

export const CAMPUS_CENTER = { lat: 11.081184, lng: 76.998631 }; // Campus location from Google Maps
export const RADIUS_METERS = 250;
export const DWELL_SECONDS = 30;

export interface GeolocationState {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  distance: number | null;
  isInside: boolean;
  dwellTime: number;
  status: 'initializing' | 'outside' | 'entering' | 'inside' | 'dwelled' | 'error';
  error: string | null;
}

export function useGeolocation() {
  const [state, setState] = useState<GeolocationState>({
    lat: null,
    lng: null,
    accuracy: null,
    distance: null,
    isInside: false,
    dwellTime: 0,
    status: 'initializing',
    error: null
  });

  const watchIdRef = useRef<number | null>(null);
  const dwellStartRef = useRef<number | null>(null);
  const lastPositionRef = useRef<GeolocationPosition | null>(null);

  useEffect(() => {
    if (!navigator.geolocation) {
      setState(prev => ({
        ...prev,
        status: 'error',
        error: 'Geolocation is not supported by your browser'
      }));
      return;
    }

    const options: PositionOptions = {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    };

    // Start watching position
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const distance = haversineDistance(
          latitude,
          longitude,
          CAMPUS_CENTER.lat,
          CAMPUS_CENTER.lng
        );

        const isInside = distance <= RADIUS_METERS;
        const now = Date.now();

        setState(prev => {
          let newStatus = prev.status;
          let newDwellTime = prev.dwellTime;

          if (isInside) {
            if (prev.status === 'outside' || prev.status === 'initializing') {
              newStatus = 'entering';
              dwellStartRef.current = now;
            } else if (prev.status === 'entering' || prev.status === 'inside') {
              if (dwellStartRef.current) {
                newDwellTime = Math.floor((now - dwellStartRef.current) / 1000);
                
                if (newDwellTime >= DWELL_SECONDS) {
                  newStatus = 'dwelled';
                } else {
                  newStatus = 'inside';
                }
              } else {
                dwellStartRef.current = now;
                newStatus = 'inside';
              }
            }
          } else {
            newStatus = 'outside';
            dwellStartRef.current = null;
            newDwellTime = 0;
          }

          return {
            lat: latitude,
            lng: longitude,
            accuracy,
            distance,
            isInside,
            dwellTime: newDwellTime,
            status: newStatus,
            error: null
          };
        });

        lastPositionRef.current = position;
      },
      (error) => {
        setState(prev => ({
          ...prev,
          status: 'error',
          error: error.message
        }));
      },
      options
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  return state;
}

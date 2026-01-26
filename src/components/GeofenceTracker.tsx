import { useGeolocation, CAMPUS_CENTER, RADIUS_METERS, DWELL_SECONDS } from '../hooks/useGeolocation';

export default function GeofenceTracker() {
  const geoState = useGeolocation();

  const getStatusMessage = () => {
    switch (geoState.status) {
      case 'initializing':
        return 'Initializing GPS...';
      case 'outside':
        return `Outside campus (${geoState.distance?.toFixed(0) || 0}m away)`;
      case 'entering':
        return 'Entering campus...';
      case 'inside':
        return `Stay for ${DWELL_SECONDS - geoState.dwellTime}s more...`;
      case 'dwelled':
        return 'GPS ✓ Location verified';
      case 'error':
        return `GPS Error: ${geoState.error}`;
      default:
        return 'Checking location...';
    }
  };

  const getStatusColor = () => {
    switch (geoState.status) {
      case 'dwelled':
        return 'text-green-600 bg-green-50';
      case 'inside':
      case 'entering':
        return 'text-blue-600 bg-blue-50';
      case 'error':
        return 'text-red-600 bg-red-50';
      default:
        return 'text-gray-600 bg-gray-50';
    }
  };

  return (
    <div className="w-full">
      <div className={`p-4 rounded-lg border-2 ${getStatusColor()}`}>
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-semibold">Location Status</h3>
          {geoState.status === 'dwelled' && (
            <span className="text-2xl">✓</span>
          )}
        </div>
        
        <p className="text-sm mb-2">{getStatusMessage()}</p>
        
        {geoState.lat && geoState.lng && (
          <div className="text-xs space-y-1 mt-3 pt-3 border-t border-current/20">
            <div className="flex justify-between">
              <span>Distance:</span>
              <span className="font-mono">{geoState.distance?.toFixed(0) || 0}m</span>
            </div>
            <div className="flex justify-between">
              <span>Accuracy:</span>
              <span className="font-mono">{geoState.accuracy?.toFixed(0) || 0}m</span>
            </div>
            <div className="flex justify-between">
              <span>Coordinates:</span>
              <span className="font-mono text-[10px]">
                {geoState.lat.toFixed(6)}, {geoState.lng.toFixed(6)}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

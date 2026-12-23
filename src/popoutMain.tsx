import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BroadcastReceiver } from './engine/broadcastSync';
import { createInitialSnapshot } from './engine/stateMachine';
import type { CameraPreset, InessaSnapshot } from './types/state';
import { Corridor3D } from './ui/viewports/Corridor3D';
import './ui/styles/chassis.css';

const PopoutCorridorApp: React.FC = () => {
  const [snapshot, setSnapshot] = useState<InessaSnapshot>(() => createInitialSnapshot());
  const receiverRef = useRef<BroadcastReceiver | null>(null);

  useEffect(() => {
    const receiver = new BroadcastReceiver((snap) => {
      setSnapshot(snap);
    });
    receiverRef.current = receiver;

    const handleUnload = () => {
      receiver.notifyClosed();
    };
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      receiver.destroy();
    };
  }, []);

  const handleOrbit = (yaw: number, pitch: number) => {
    receiverRef.current?.sendOrbit(yaw, pitch);
    setSnapshot((prev) => ({
      ...prev,
      corridorView: { ...prev.corridorView, orbitYaw: yaw, orbitPitch: pitch },
    }));
  };

  const handlePreset = (preset: CameraPreset) => {
    receiverRef.current?.sendCameraPreset(preset);
    setSnapshot((prev) => ({
      ...prev,
      corridorView: {
        ...prev.corridorView,
        cameraPreset: preset,
        orbitYaw: preset === 2 ? 0.58 : 0,
        orbitPitch: preset === 2 ? -0.24 : preset === 3 ? -0.08 : 0,
      },
    }));
  };

  return (
    <div className="popout-root">
      <Corridor3D
        snapshot={snapshot}
        isPopout
        onOrbitChange={handleOrbit}
        onPresetChange={handlePreset}
      />
    </div>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PopoutCorridorApp />
  </React.StrictMode>
);

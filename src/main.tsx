import React from 'react';
import ReactDOM from 'react-dom/client';
import { ChassisShell } from './ui/ChassisShell';
import './ui/styles/chassis.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ChassisShell />
  </React.StrictMode>
);

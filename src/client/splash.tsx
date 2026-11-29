import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { context, requestExpandedMode } from '@devvit/web/client';
import { boardNumber, todayKey } from '../shared/detour';

export const Splash = () => {
  const date = todayKey();
  return (
    <div className="flex relative flex-col justify-center items-center min-h-screen gap-3 bg-gradient-to-b from-amber-50 to-orange-100 dark:from-gray-900 dark:to-gray-800 px-4">
      <div className="text-[52px] leading-none">🧭</div>
      <h1 className="text-[26px] font-extrabold text-center text-gray-900 dark:text-white tracking-tight">
        Daily Detour #{boardNumber(date)}
      </h1>
      <p className="text-[15px] text-center text-gray-600 dark:text-gray-300 max-w-[300px]">
        Today's trail is open! Grab the 3 gems 💎, dodge the rocks 🪨, and
        plant your flag 🚩 in as few moves as you can.
      </p>
      <p className="text-[13px] text-center text-gray-500 dark:text-gray-400">
        Same puzzle for everyone, worldwide · 60 seconds to play
        {context.username ? ` · welcome back, u/${context.username}` : ''}
      </p>
      <button
        className="mt-2 flex items-center justify-center bg-[#d93900] hover:bg-[#c23300] text-white font-bold h-11 rounded-full cursor-pointer transition-colors px-6"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        🥾 Start today's hike
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);

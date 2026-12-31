import React, { useEffect, useState } from 'react';

interface SplashScreenProps {
  onFinish: () => void;
}

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const t1 = window.setTimeout(() => setExiting(true), 2050);
    const t2 = window.setTimeout(() => onFinish(), 2650);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [onFinish]);

  return (
    <div
      onClick={() => {
        setExiting(true);
        window.setTimeout(onFinish, 320);
      }}
      className={`fixed inset-0 z-[100] bg-[#F0F5FF] flex flex-col items-center justify-center px-6 cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      aria-label="Memuat doc.convert"
    >
      <div className="flex flex-col items-center text-center max-w-md w-full">
        {/* App name strictly ABOVE the satupintu.click logo */}
        <h1 className="anim-dc-title font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#081B41]">
          doc<span className="text-[#1463FF]">.convert</span>
        </h1>

        <div className="anim-dc-line my-4 h-[1.5px] w-20 bg-[#BDD4FF] rounded-full" />

        {/* Satupintu.Klik Logo */}
        <img
          src="/assets/aistudio/satupintu_3bd82f5b.png"
          alt="Satupintu.Klik"
          className="anim-dc-logo w-[220px] sm:w-[270px] h-auto object-contain"
          draggable={false}
        />

        {/* Minimal loading progress bar */}
        <div className="mt-8 w-36 h-[3px] bg-[#DCE6FA] rounded-full overflow-hidden">
          <div className="anim-dc-progress h-full w-full bg-[#1463FF] rounded-full" />
        </div>
      </div>
    </div>
  );
}

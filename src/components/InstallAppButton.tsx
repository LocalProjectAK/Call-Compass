import React, { useState } from 'react';
import { Check, Download, Laptop, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface InstallAppButtonProps {
  variant?: 'quiet' | 'button';
}

export const InstallAppButton: React.FC<InstallAppButtonProps> = ({ variant = 'quiet' }) => {
  const { canPromptNatively, isInstalled, platform, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const handleClick = async () => {
    if (isInstalled) return;
    if (canPromptNatively) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  if (isInstalled) {
    return (
      <div
        className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800 whitespace-nowrap"
        title="Running as an installed offline app"
      >
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Installed for offline use</span>
      </div>
    );
  }

  return (
    <>
      {variant === 'button' ? (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-50 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
          <span>Install app for offline use</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 transition-colors hover:text-teal-900 hover:underline whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Install offline app</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="install-guide-title" className="text-base font-semibold text-stone-900">
                  Install CallCompass on your device
                </h2>
                <p className="mt-1 text-xs text-stone-500">
                  Launch directly from your Dock or Start Menu and use it fully offline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700"
                aria-label="Close install instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm text-stone-700">
              {platform === 'ios-safari' ? (
                <div className="rounded-lg border border-stone-200 bg-stone-50 p-4">
                  <div className="flex items-center gap-2 font-medium text-stone-900">
                    <Smartphone className="h-4 w-4 text-teal-700" aria-hidden="true" />
                    <span>iPhone &amp; iPad (Safari)</span>
                  </div>
                  <ol className="mt-2.5 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-stone-600">
                    <li>Tap the <strong>Share</strong> icon in the Safari toolbar.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Confirm <strong>Add</strong> to open CallCompass in standalone mode.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div
                    className={`rounded-lg border p-4 ${
                      platform === 'chromium'
                        ? 'border-teal-200 bg-teal-50/40'
                        : 'border-stone-200 bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-medium text-stone-900">
                      <Laptop className="h-4 w-4 text-teal-700" aria-hidden="true" />
                      <span>Windows &amp; Mac (Chrome / Edge / Brave)</span>
                    </div>
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-relaxed text-stone-600">
                      <li>Look at the right edge of the browser address bar for the <strong>Install icon</strong>.</li>
                      <li>Or open the browser menu (<strong>⋮</strong> or <strong>⋯</strong>) and select <strong>Install CallCompass</strong>.</li>
                    </ol>
                  </div>

                  <div
                    className={`rounded-lg border p-4 ${
                      platform === 'mac-safari'
                        ? 'border-teal-200 bg-teal-50/40'
                        : 'border-stone-200 bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-medium text-stone-900">
                      <Laptop className="h-4 w-4 text-stone-600" aria-hidden="true" />
                      <span>Mac (Safari)</span>
                    </div>
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-relaxed text-stone-600">
                      <li>Click <strong>File</strong> in the top Mac menu bar (or the Share button in Safari).</li>
                      <li>Choose <strong>Add to Dock…</strong> and click <strong>Add</strong>.</li>
                    </ol>
                  </div>

                  {platform === 'firefox' && (
                    <p className="text-xs leading-relaxed text-stone-500">
                      Firefox desktop does not show an automatic install popup yet. Keep this tab bookmarked—all app files are still cached locally for offline use.
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

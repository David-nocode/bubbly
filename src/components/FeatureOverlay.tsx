import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Loader2,
  X,
} from 'lucide-react';
import {
  GradientThemeId,
  PRODUCT_FEATURES,
  PRODUCT_GRADIENTS,
  ProductFeature,
} from '../data/features';
import { WaitlistEntryInput } from '../lib/googleSheets';

interface FeatureOverlayProps {
  isOpen: boolean;
  activeFeatureIndex: number;
  initialShowBuyForm: boolean;
  selectedGradient: GradientThemeId;
  onSelectGradient: (gradient: GradientThemeId) => void;
  hasConnectedSheet?: boolean;
  onClose: () => void;
  onSelectFeature: (index: number) => void;
  onSubmitWaitlist: (entry: WaitlistEntryInput) => Promise<{
    savedToSheet: boolean;
    sheetUrl?: string;
    errorMessage?: string;
  }>;
}

const WORTH_OPTIONS = ['250', '275', '300', '325', '350', '375', '400'];

export const FeatureOverlay: React.FC<FeatureOverlayProps> = ({
  isOpen,
  activeFeatureIndex,
  initialShowBuyForm,
  selectedGradient,
  onSelectGradient,
  hasConnectedSheet = false,
  onClose,
  onSelectFeature,
  onSubmitWaitlist,
}) => {
  const [showBuyForm, setShowBuyForm] = useState(initialShowBuyForm);
  const [imageError, setImageError] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [worthAmount, setWorthAmount] = useState('250');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<{
    savedToSheet: boolean;
    sheetUrl?: string;
    entry: WaitlistEntryInput;
  } | null>(null);

  const feature: ProductFeature =
    PRODUCT_FEATURES[activeFeatureIndex] || PRODUCT_FEATURES[0];

  useEffect(() => {
    setShowBuyForm(initialShowBuyForm);
    setSubmissionResult(null);
    setFormError(null);
  }, [initialShowBuyForm, isOpen]);

  useEffect(() => {
    setImageError(false);
  }, [activeFeatureIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const validateAndSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const numericWorth = Number(worthAmount.replace(/[^0-9.]/g, ''));

    const normalizedPhone = trimmedPhone.replace(/[\s\-()]/g, '');
    const isGhanaPhone = /^(?:0[0-9]{9}|\+?233[0-9]{9})$/.test(normalizedPhone);

    if (trimmedName.length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!isGhanaPhone) {
      setFormError(
        'Please enter a valid Ghana phone number (e.g. 024 123 4567 or +233 24 123 4567).',
      );
      return;
    }
    if (!Number.isFinite(numericWorth) || numericWorth < 250 || numericWorth > 400) {
      setFormError(
        'Please select an amount between GH₵250 and GH₵400.',
      );
      return;
    }

    const chosenGradient =
      PRODUCT_GRADIENTS.find((g) => g.id === selectedGradient) ||
      PRODUCT_GRADIENTS[0];

    const entry: WaitlistEntryInput = {
      name: trimmedName,
      email: trimmedEmail,
      phone: trimmedPhone,
      worthAmount: `GH₵${numericWorth.toFixed(0)}`,
      preferredFinish: chosenGradient.name,
      exploredFeature: `${feature.index}. ${feature.title}`,
    };

    setIsSubmitting(true);
    try {
      const result = await onSubmitWaitlist(entry);
      if (result.errorMessage && !result.savedToSheet) {
        setFormError(result.errorMessage);
        return;
      }
      setSubmissionResult({
        savedToSheet: result.savedToSheet,
        sheetUrl: result.sheetUrl,
        entry,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/45 p-4 md:p-8 transition-opacity duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feature-overlay-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl max-h-[92vh] overflow-y-auto bg-[#F5F3EE] text-[#161513] border border-[#161513]/15 shadow-2xl grid grid-cols-1 lg:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close overlay"
          className="absolute top-4 right-4 z-20 flex h-10 w-10 items-center justify-center border border-[#161513]/15 bg-[#F5F3EE]/95 text-[#161513] hover:bg-[#161513] hover:text-[#F5F3EE] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#161513]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Left Column: Feature Visual + 01-04 Switcher */}
        <div className="lg:col-span-6 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#161513]/12 bg-[#EBE9E4]">
          <div className="relative h-[340px] sm:h-[400px] lg:h-[430px] w-full overflow-hidden bg-[#E2DFD8]">
            {!imageError ? (
              <img
                src={feature.image}
                alt={feature.title}
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className={`h-full w-full object-cover ${
                  feature.imageObjectClass || 'object-top'
                } transition-transform duration-500`}
              />
            ) : (
              <div
                className={`h-full w-full bg-gradient-to-br ${feature.fallbackGradient} flex flex-col items-center justify-center p-8 text-center`}
              >
                <span className="font-serif text-3xl text-[#161513]">
                  {feature.title}
                </span>
                <span className="mt-2 text-sm text-[#161513]/70">
                  {feature.tagline}
                </span>
              </div>
            )}
          </div>

          {/* 01 - 04 Gallery Switcher Bar */}
          <div className="p-5 md:p-6 border-t border-[#161513]/12 bg-[#EFECE6]">
            <div className="flex items-center justify-between text-xs tracking-wider text-[#161513]/65 mb-3">
              <span>Features</span>
              <span className="tabular-nums font-medium">
                {feature.index} — 04
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2.5">
              {PRODUCT_FEATURES.map((item, idx) => {
                const isActive = idx === activeFeatureIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectFeature(idx);
                      setShowBuyForm(false);
                      setSubmissionResult(null);
                    }}
                    className={`group text-left border transition-colors p-1 ${
                      isActive
                        ? 'border-[#161513] bg-[#F5F3EE]'
                        : 'border-[#161513]/15 bg-transparent hover:border-[#161513]/45'
                    }`}
                  >
                    <div className="aspect-square w-full overflow-hidden bg-[#DDD9D0]">
                      <img
                        src={item.image}
                        alt={item.shortLabel}
                        referrerPolicy="no-referrer"
                        className={`h-full w-full object-cover ${
                          item.imageObjectClass || 'object-top'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Editorial Copy OR Buy/Waitlist Form */}
        <div className="lg:col-span-6 p-6 md:p-10 flex flex-col justify-between">
          {!showBuyForm ? (
            <>
              <div>
                <div className="flex items-center gap-2 text-xs text-[#161513]/60 mb-4 pr-10">
                  <span className="tabular-nums font-medium">
                    Feature {feature.index}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Bubbly Edition 01</span>
                </div>

                <h2
                  id="feature-overlay-title"
                  className="font-serif text-3xl md:text-4xl leading-[1.08] tracking-tight text-[#161513] text-balance"
                >
                  {feature.title}
                </h2>

                <p className="mt-3 text-base font-medium text-[#161513]/85">
                  {feature.tagline}
                </p>

                <p className="mt-4 text-[15px] leading-relaxed text-[#161513]/75">
                  {feature.description}
                </p>

                {/* Technical Specs Table */}
                <div className="mt-7 border-t border-[#161513]/12">
                  {feature.specs.map((spec) => (
                    <div
                      key={spec.label}
                      className="py-3 border-b border-[#161513]/12 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 text-sm"
                    >
                      <span className="text-[#161513]/60">{spec.label}</span>
                      <span className="font-medium text-[#161513] sm:text-right">
                        {spec.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-8 pt-4 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setShowBuyForm(true)}
                  className="h-11 px-7 bg-[#161513] text-[#F5F3EE] text-sm font-medium tracking-wide hover:bg-[#2B2926] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 w-full sm:w-auto"
                >
                  <span>Buy — Join Waitlist</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </>
          ) : submissionResult ? (
            /* Confirmation View */
            <div className="flex flex-col justify-between h-full">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#161513]/60 mb-4 pr-10">
                  <span>Waitlist Confirmation</span>
                  <span aria-hidden="true">·</span>
                  <span>Bubbly</span>
                </div>

                <div className="inline-flex h-10 w-10 items-center justify-center border border-[#161513]/20 bg-[#EBE9E4] text-[#161513] mb-4">
                  <Check className="h-5 w-5" />
                </div>

                <h2
                  id="feature-overlay-title"
                  className="font-serif text-3xl md:text-4xl leading-tight text-[#161513]"
                >
                  You are on the list, {submissionResult.entry.name.split(' ')[0]}.
                </h2>

                <p className="mt-3 text-sm leading-relaxed text-[#161513]/75">
                  Your waitlist reservation and details have been recorded. We will
                  reach out as soon as your Bubbly edition is ready.
                </p>

                <div className="mt-6 border-t border-[#161513]/12 text-sm">
                  <div className="py-2.5 border-b border-[#161513]/12 flex justify-between gap-4">
                    <span className="text-[#161513]/60">Name</span>
                    <span className="font-medium">{submissionResult.entry.name}</span>
                  </div>
                  <div className="py-2.5 border-b border-[#161513]/12 flex justify-between gap-4">
                    <span className="text-[#161513]/60">Email</span>
                    <span className="font-medium">{submissionResult.entry.email}</span>
                  </div>
                  <div className="py-2.5 border-b border-[#161513]/12 flex justify-between gap-4">
                    <span className="text-[#161513]/60">Phone</span>
                    <span className="font-medium tabular-nums">
                      {submissionResult.entry.phone}
                    </span>
                  </div>
                  <div className="py-2.5 border-b border-[#161513]/12 flex justify-between gap-4">
                    <span className="text-[#161513]/60">Worth to you</span>
                    <span className="font-medium tabular-nums">
                      {submissionResult.entry.worthAmount}
                    </span>
                  </div>
                  <div className="py-2.5 border-b border-[#161513]/12 flex justify-between gap-4">
                    <span className="text-[#161513]/60">Edition</span>
                    <span className="font-medium">
                      {submissionResult.entry.preferredFinish}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-7 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSubmissionResult(null);
                    setShowBuyForm(false);
                  }}
                  className="h-11 px-4 border border-[#161513]/20 text-sm text-[#161513] hover:bg-[#161513]/5 transition-colors whitespace-nowrap"
                >
                  Back to Feature
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-11 px-6 bg-[#161513] text-[#F5F3EE] text-sm font-medium hover:bg-[#2B2926] transition-colors whitespace-nowrap"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Waitlist Buy Form */
            <form
              onSubmit={validateAndSubmit}
              className="flex flex-col justify-between h-full"
              noValidate
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3 pr-10">
                  <button
                    type="button"
                    onClick={() => setShowBuyForm(false)}
                    className="inline-flex items-center gap-1.5 text-xs text-[#161513]/70 hover:text-[#161513] transition-colors whitespace-nowrap"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back to {feature.shortLabel}</span>
                  </button>
                  <span className="text-xs text-[#161513]/55">
                    Early Access Waitlist
                  </span>
                </div>

                <h2
                  id="feature-overlay-title"
                  className="font-serif text-3xl leading-tight text-[#161513]"
                >
                  Reserve Your Bubbly
                </h2>
                <p className="mt-1.5 text-sm text-[#161513]/70">
                  Share your details and tell us what Bubbly is worth to you.
                </p>

                <div className="mt-5 space-y-3.5">
                  <div>
                    <label
                      htmlFor="waitlist-name"
                      className="block text-xs font-medium text-[#161513]/80 mb-1"
                    >
                      Full Name
                    </label>
                    <input
                      id="waitlist-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Amara Mensah"
                      className="w-full h-10 px-3 bg-[#F5F3EE] border border-[#161513]/25 text-sm text-[#161513] placeholder:text-[#161513]/35 focus:border-[#161513] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="waitlist-email"
                        className="block text-xs font-medium text-[#161513]/80 mb-1"
                      >
                        Email Address
                      </label>
                      <input
                        id="waitlist-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="amara@example.com"
                        className="w-full h-10 px-3 bg-[#F5F3EE] border border-[#161513]/25 text-sm text-[#161513] placeholder:text-[#161513]/35 focus:border-[#161513] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="waitlist-phone"
                        className="block text-xs font-medium text-[#161513]/80 mb-1"
                      >
                        Phone Number (Ghana)
                      </label>
                      <input
                        id="waitlist-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="024 123 4567"
                        className="w-full h-10 px-3 bg-[#F5F3EE] border border-[#161513]/25 text-sm text-[#161513] placeholder:text-[#161513]/35 focus:border-[#161513] focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#161513]/80 mb-1.5">
                      Gradient Colour
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      {PRODUCT_GRADIENTS.map((gradient) => {
                        const isSelected = gradient.id === selectedGradient;
                        return (
                          <button
                            key={gradient.id}
                            type="button"
                            onClick={() => onSelectGradient(gradient.id)}
                            className={`h-10 px-3 border flex items-center gap-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'border-[#161513] bg-[#161513] text-[#F5F3EE]'
                                : 'border-[#161513]/20 bg-[#EBE9E4]/60 text-[#161513] hover:border-[#161513]/50'
                            }`}
                          >
                            <span
                              className="h-4 w-4 shrink-0 border border-black/15"
                              style={{
                                background: `linear-gradient(180deg, ${gradient.topColor} 0%, ${gradient.bottomColor} 100%)`,
                              }}
                              aria-hidden="true"
                            />
                            <span>{gradient.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="waitlist-worth"
                      className="block text-xs font-medium text-[#161513]/80 mb-1"
                    >
                      How much is Bubbly worth to you? (GH₵250 – GH₵400)
                    </label>
                    <div className="relative">
                      <select
                        id="waitlist-worth"
                        value={worthAmount}
                        onChange={(e) => setWorthAmount(e.target.value)}
                        className="w-full h-10 appearance-none pl-3 pr-10 bg-[#F5F3EE] border border-[#161513]/25 text-sm text-[#161513] tabular-nums focus:border-[#161513] focus:outline-none cursor-pointer"
                      >
                        {WORTH_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            GH₵{option}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#161513]/75"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </div>

                {formError && (
                  <p className="mt-3 text-xs font-medium text-red-700" role="alert">
                    {formError}
                  </p>
                )}
              </div>

              <div className="mt-6 pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-11 px-7 bg-[#161513] text-[#F5F3EE] text-sm font-medium hover:bg-[#2B2926] disabled:opacity-50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>
                      {hasConnectedSheet ? 'Save' : 'Join Waitlist'}
                    </span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

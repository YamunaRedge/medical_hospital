"use client";

import { useEffect, useState } from "react";
import type { FocusEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { Photo } from "@/components/sections";
import { span, tx } from "@/lib/format";
import type { Doctor, OpdRow } from "@/lib/types";

type Labels = {
  region: string;
  featured: string;
  experience: string;
  available: string;
  notToday: string;
  viewProfile: string;
  previous: string;
  next: string;
  pause: string;
  play: string;
  goTo: string;
};

export function FeaturedDoctors({ doctors, opd, locale, hrefPrefix, labels }: { doctors: Doctor[]; opd: OpdRow[]; locale: string; hrefPrefix: string; labels: Labels }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [rotationRequested, setRotationRequested] = useState(true);
  const [motionAllowed, setMotionAllowed] = useState(false);
  const [motionPreferenceResolved, setMotionPreferenceResolved] = useState(false);
  const [pointerInside, setPointerInside] = useState(false);
  const [focusInside, setFocusInside] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => {
      setMotionAllowed(!preference.matches);
      setMotionPreferenceResolved(true);
    };
    updateMotionPreference();
    preference.addEventListener("change", updateMotionPreference);
    return () => preference.removeEventListener("change", updateMotionPreference);
  }, []);

  const rotating = doctors.length > 1 && motionAllowed && rotationRequested && !pointerInside && !focusInside;

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % doctors.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [doctors.length, rotating]);

  if (!doctors.length) return null;

  const moveTo = (index: number) => {
    setActiveIndex((index + doctors.length) % doctors.length);
    setRotationRequested(false);
  };
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusInside(false);
  };

  return (
    <div
      className="mt-8"
      onPointerEnter={() => setPointerInside(true)}
      onPointerLeave={() => setPointerInside(false)}
      onFocusCapture={() => setFocusInside(true)}
      onBlurCapture={handleBlur}
      data-testid="featured-doctors"
    >
      <div role="region" aria-roledescription="carousel" aria-label={labels.region} className="relative">
        {doctors.map((doctor, index) => {
          const active = index === activeIndex;
          const availability = opd.find((row) => row.doctor.id === doctor.id && !row.onLeave);
          const name = tx(doctor, "name", locale);
          const department = doctor.departments[0] ? tx(doctor.departments[0], "name", locale) : "";
          const qualifications = tx(doctor, "qualifications", locale);

          return (
            <article
              key={doctor.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} / ${doctors.length}`}
              aria-hidden={!active}
              inert={!active}
              data-testid="featured-doctor-slide"
              data-active={active ? "true" : "false"}
              className={`grid transition-[opacity,transform] duration-500 ease-out ${active ? "relative translate-y-0 opacity-100" : "pointer-events-none absolute inset-0 translate-y-2 opacity-0"}`}
            >
              <Link
                prefetch={false}
                href={`${hrefPrefix}/doctors/${doctor.slug}`}
                aria-label={`${name}, ${labels.viewProfile}`}
                className="group relative isolate flex min-h-[390px] overflow-hidden bg-gradient-to-br from-[#8FB8E8] via-[#023F75] to-[#011C36] text-white md:min-h-[420px]"
              >
                <div className="absolute -right-10 -top-20 size-64 rounded-full bg-[#C31121]/35 blur-3xl" aria-hidden />
                <div className="absolute -bottom-24 left-[38%] size-72 rounded-full bg-[#8FB8E8]/35 blur-3xl" aria-hidden />
                <Photo
                  media={doctor.photoMedia}
                  locale={locale}
                  sizes="(max-width: 768px) 70vw, 48vw"
                  className="absolute inset-y-0 right-0 w-[68%] opacity-90 transition-transform duration-700 group-hover:scale-[1.03] md:w-[52%]"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#011C36]/95 via-[#023F75]/85 via-45% to-[#011C36]/15 md:via-55%" aria-hidden />
                <div className="absolute inset-0 bg-gradient-to-t from-[#011C36]/70 via-transparent to-[#011C36]/10 md:hidden" aria-hidden />

                <div className="relative z-10 flex w-full flex-col justify-between p-6 sm:p-8 md:p-10">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-8 items-center rounded-full border border-red/50 bg-red/35 px-3 text-small font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] backdrop-blur-xl">
                      {labels.featured}
                    </span>
                    <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-small font-semibold tabular-nums text-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-xl">
                      {String(index + 1).padStart(2, "0")} <span aria-hidden>/</span> {String(doctors.length).padStart(2, "0")}
                    </span>
                  </div>

                  <div className="max-w-[76%] border-l-2 border-white/50 py-2 pl-4 sm:pl-5 md:max-w-[60%] md:pl-6">
                    {department ? <p className="mb-2 text-small font-semibold tracking-wide text-[#BFD9F5]">{department}</p> : null}
                    <h3 className="text-[1.75rem] font-bold leading-tight sm:text-4xl md:text-[2.75rem]">{name}</h3>
                    <p className="mt-2 text-body leading-snug text-white/85">{tx(doctor, "designation", locale)}</p>
                    {qualifications ? <p className="mt-1 text-small text-white/70">{qualifications}</p> : null}

                    <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-small">
                      <span className="inline-flex items-center gap-2">
                        <span className="text-h3 font-bold text-white">{doctor.experienceYears}+</span>
                        <span className="text-white/75">{labels.experience}</span>
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className={`size-2.5 rounded-full ${availability ? "bg-[#65D79A]" : "bg-white/50"}`} aria-hidden />
                        <span className={availability ? "text-[#B9F2D0]" : "text-white/75"}>
                          {availability ? `${labels.available} · ${span(availability.startMinute, availability.endMinute, locale)}` : labels.notToday}
                        </span>
                      </span>
                    </div>

                    <span className="mt-6 inline-flex h-12 items-center gap-2 rounded-base border border-white/70 bg-white/90 px-5 font-semibold text-navy shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] backdrop-blur-xl transition-colors group-hover:bg-white">
                      {labels.viewProfile}
                      <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
                    </span>
                  </div>
                </div>
              </Link>
            </article>
          );
        })}

        {doctors.length > 1 ? (
          <div className="absolute bottom-5 right-5 z-20 flex items-center gap-2 sm:bottom-7 sm:right-7">
            <button type="button" aria-label={labels.previous} onClick={() => moveTo(activeIndex - 1)} className="flex size-11 items-center justify-center rounded-full border border-white/45 bg-[#023F75]/45 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] backdrop-blur-xl transition-colors hover:bg-white hover:text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button type="button" aria-label={labels.next} onClick={() => moveTo(activeIndex + 1)} className="flex size-11 items-center justify-center rounded-full border border-white/45 bg-[#C31121]/45 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] backdrop-blur-xl transition-colors hover:bg-white hover:text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>

      {doctors.length > 1 ? (
        <div className="mt-4 flex min-h-12 items-center justify-between gap-4">
          <div className="flex items-center gap-2" role="group" aria-label={labels.region}>
            {doctors.map((doctor, index) => (
              <button
                key={doctor.id}
                type="button"
                aria-label={labels.goTo.replace("{index}", String(index + 1))}
                aria-current={index === activeIndex ? "true" : undefined}
                onClick={() => moveTo(index)}
                className={`h-3 rounded-full transition-all ${index === activeIndex ? "w-8 bg-navy" : "w-3 bg-[#B7C8DA] hover:bg-navy/60"} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy`}
              />
            ))}
          </div>
          {motionPreferenceResolved && motionAllowed ? (
            <button
              type="button"
              aria-label={rotationRequested ? labels.pause : labels.play}
              onClick={() => {
                setRotationRequested((playing) => !playing);
                setFocusInside(false);
              }}
              className="inline-flex h-11 items-center gap-2 rounded-base px-3 text-small font-semibold text-navy transition-colors hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
            >
              {rotationRequested ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
              <span className="hidden sm:inline">{rotationRequested ? labels.pause : labels.play}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

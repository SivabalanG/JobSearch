import React, { useState } from 'react';
import {
  Briefcase,
  Check,
  Edit3,
  GraduationCap,
  MapPin,
  Palette,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AiServiceStatus,
  JobExpectations,
  SourceAdapterStatus,
  SourceToggleConfig,
  StaticCandidateProfile,
} from '../types';

interface MyProfileViewProps {
  profile: StaticCandidateProfile;
  expectations: JobExpectations;
  sourceConfig: SourceToggleConfig;
  sourcesStatus: SourceAdapterStatus[];
  aiStatus: AiServiceStatus | null;
  lastSearchDate: string | null;
  isHunting: boolean;
  onStartHunt: () => void;
  onUpdateProfile: (next: StaticCandidateProfile) => void;
  onResetProfile: () => void;
  onNavigate: (tab: 'expectations' | 'sources' | 'hunt' | 'providers') => void;
  onOpenThemeSettings: () => void;
}

export function MyProfileView({
  profile,
  expectations,
  sourceConfig,
  sourcesStatus,
  aiStatus,
  lastSearchDate,
  isHunting,
  onStartHunt,
  onUpdateProfile,
  onResetProfile,
  onNavigate,
  onOpenThemeSettings,
}: MyProfileViewProps) {
  const [editing, setEditing] = useState(false);
  const [draftLocation, setDraftLocation] = useState(profile.currentLocation);
  const [draftDesignation, setDraftDesignation] = useState(
    profile.currentDesignation
  );
  const [draftAvailability, setDraftAvailability] = useState(
    profile.availability
  );
  const [draftAchievements, setDraftAchievements] = useState(
    profile.achievements.join('\n')
  );
  const [savedNotice, setSavedNotice] = useState(false);

  const enabledPlatformsCount = Object.values(
    sourceConfig.apify.platforms
  ).filter((p) => p.enabled).length;

  const apifyStatus = sourcesStatus.find((s) => s.id === 'apify');

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedAchievements = draftAchievements
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    onUpdateProfile({
      ...profile,
      currentLocation: draftLocation.trim() || profile.currentLocation,
      currentDesignation: draftDesignation.trim() || profile.currentDesignation,
      availability: draftAvailability.trim() || profile.availability,
      achievements:
        cleanedAchievements.length > 0
          ? cleanedAchievements
          : profile.achievements,
    });
    setEditing(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleReset = () => {
    onResetProfile();
    setEditing(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Command Center Hero */}
      <section className="rounded-xl border sjh-card p-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider sjh-accent-text">
                Personal AI Command Center
              </span>
              <span>·</span>
              <span>Predefined Static Profile</span>
              <span>·</span>
              <span className="text-emerald-400">{profile.availability}</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-50">
              {profile.name}
            </h2>
            <p className="text-sm text-slate-300">
              {profile.currentDesignation} · {profile.previousOrganization} (
              {profile.productWorkedOn})
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-slate-500" />
                {profile.currentLocation}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5 text-slate-500" />
                {profile.professionalExperienceLabel} ({profile.employmentPeriod})
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1.5">
                <GraduationCap className="h-3.5 w-3.5 text-slate-500" />
                {profile.education} (CGPA {profile.cgpa})
              </span>
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onOpenThemeSettings}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700/80 sjh-card-deep px-4 py-3 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
            >
              <Palette className="h-4 w-4 sjh-accent-text" />
              Theme Settings
            </button>
            <button
              type="button"
              onClick={onStartHunt}
              disabled={isHunting}
              className="inline-flex items-center justify-center gap-2.5 rounded-lg sjh-btn-primary px-6 py-3.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              {isHunting ? 'RUNNING AI JOB HUNT...' : 'START AI JOB HUNT'}
            </button>
          </div>
        </div>

        {/* Key Metrics Strip */}
        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-5 sm:grid-cols-4">
          <div className="rounded-lg border sjh-card-deep p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Current / Expected CTC
            </p>
            <p className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
              ₹{expectations.currentCtcLpa} LPA → ₹{expectations.expectedCtcLpa}{' '}
              LPA
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
              Target band ₹{expectations.preferredMinLpa}–
              {expectations.preferredMaxLpa} LPA
            </p>
          </div>

          <div className="rounded-lg border sjh-card-deep p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Preferred Locations
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-100 truncate">
              {expectations.preferredLocations.join(', ')}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {expectations.workModes.join(' · ')}
            </p>
          </div>

          <div className="rounded-lg border sjh-card-deep p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Apify Collection
            </p>
            <p className="mt-1 font-mono text-base font-semibold text-slate-100 tabular-nums">
              {apifyStatus?.configured
                ? `Ready · ${enabledPlatformsCount}/3 Actors`
                : `Key Pending · ${enabledPlatformsCount}/3 Actors`}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('sources')}
              className="mt-0.5 text-[11px] font-medium sjh-accent-text hover:opacity-80"
            >
              LinkedIn · Naukri · Indeed →
            </button>
          </div>

          <div className="rounded-lg border sjh-card-deep p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              AI Engine &amp; Last Run
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-100">
              <Sparkles
                className={`h-3.5 w-3.5 ${
                  aiStatus?.configured ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              {aiStatus?.configured
                ? `${aiStatus.provider.toUpperCase()} Ready`
                : 'Key Required'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('providers')}
              className="mt-0.5 text-[11px] font-medium sjh-accent-text hover:opacity-80 tabular-nums"
            >
              {lastSearchDate
                ? `Last: ${new Date(lastSearchDate).toLocaleDateString()} · Providers →`
                : 'Configure AI Providers →'}
            </button>
          </div>
        </div>
      </section>

      {/* Profile Summary + Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 Columns: Experience, Achievements & Earlier Training */}
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Core Experience &amp; Verified Evidence
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Used directly as factual evidence when Gemini scores job
                  descriptions. No resume upload required.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                    <Check className="h-3.5 w-3.5" />
                    Updated
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDraftLocation(profile.currentLocation);
                    setDraftDesignation(profile.currentDesignation);
                    setDraftAvailability(profile.availability);
                    setDraftAchievements(profile.achievements.join('\n'));
                    setEditing((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  {editing ? 'Cancel' : 'Edit Profile'}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-transparent px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200"
                  title="Restore predefined profile defaults"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            </div>

            {editing ? (
              <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Current Designation
                    </label>
                    <input
                      type="text"
                      value={draftDesignation}
                      onChange={(e) => setDraftDesignation(e.target.value)}
                      className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Current Location
                    </label>
                    <input
                      type="text"
                      value={draftLocation}
                      onChange={(e) => setDraftLocation(e.target.value)}
                      className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Availability
                    </label>
                    <input
                      type="text"
                      value={draftAvailability}
                      onChange={(e) => setDraftAvailability(e.target.value)}
                      className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Professional Achievements (one per line)
                  </label>
                  <textarea
                    rows={6}
                    value={draftAchievements}
                    onChange={(e) => setDraftAchievements(e.target.value)}
                    className="w-full rounded-md border border-slate-700 bg-[#0B1120] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                  >
                    Save Profile Changes
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-5 space-y-5">
                <div className="rounded-lg border border-slate-800/80 bg-[#0B1120] p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-100">
                      {profile.previousOrganization} —{' '}
                      {profile.currentDesignation}
                    </h4>
                    <span className="font-mono text-xs text-blue-400 tabular-nums">
                      {profile.employmentPeriod} ·{' '}
                      {profile.professionalExperienceLabel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Product: {profile.productWorkedOn}
                  </p>
                  <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300">
                    {profile.achievements.map((item, idx) => (
                      <li key={idx} className="flex gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Earlier Trainee Experience kept strictly separate */}
                <div className="rounded-lg border border-slate-800/70 bg-[#090D16] p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Earlier Training Experience (Tracked Separately)
                    </h4>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {profile.earlierExperience.period}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-slate-200">
                    {profile.earlierExperience.organization} —{' '}
                    {profile.earlierExperience.role}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {profile.earlierExperience.note}
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Technical Skills Matrix */}
        <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-5">
          <div className="border-b border-slate-800 pb-4">
            <h3 className="text-base font-semibold text-slate-100">
              Verified Technical Stack
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Primary .NET, C#, React &amp; SQL Server competency map
            </p>
          </div>

          <SkillGroupList title="Backend" items={profile.skills.backend} />
          <SkillGroupList title="Frontend" items={profile.skills.frontend} />
          <SkillGroupList title="Database" items={profile.skills.database} />
          <SkillGroupList title="Tools & DevOps" items={profile.skills.tools} />
          <SkillGroupList
            title="Engineering Strengths"
            items={profile.skills.otherStrengths}
          />

          <div className="border-t border-slate-800 pt-4">
            <div className="flex items-start gap-2 text-xs text-slate-400">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                Zero personal email or phone numbers are stored in source files.
                API tokens stay strictly server-side.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('expectations')}
              className="mt-3 w-full rounded-md border border-slate-700 bg-[#0B1120] py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Review Job Expectations &amp; CTC Rules
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function SkillGroupList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {title}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-slate-300">
        {items.join(' · ')}
      </p>
    </div>
  );
}

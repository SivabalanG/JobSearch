import type {
  AiProviderId,
  AiProviderModelOption,
  AiProviderRoutingConfig,
  JobExpectations,
  SourceToggleConfig,
  StaticCandidateProfile,
  ThemeId,
  ThemePreferences,
} from '../types';

export const STATIC_CANDIDATE_PROFILE: StaticCandidateProfile = {
  name: 'Sivabalan Ganesan',
  currentLocation: 'Chennai, Tamil Nadu',
  currentDesignation: 'Software Developer Level 3',
  previousOrganization: 'Syncfusion Software Pvt. Ltd.',
  professionalExperienceYears: 3.5,
  professionalExperienceLabel: '3.5+ years',
  employmentPeriod: 'November 2022 – June 2026',
  productWorkedOn: 'Bold BI — Enterprise Analytics Platform',
  availability: 'Immediate Joiner',
  education: 'B.Tech Information Technology',
  cgpa: '8.0',
  earlierExperience: {
    organization: 'Avasoft',
    role: 'Software Trainee Engineer',
    period: 'June 2022 – October 2022',
    note: 'Kept separate from 3.5+ years of professional developer experience.',
  },
  skills: {
    backend: [
      'C#',
      '.NET',
      'ASP.NET Core',
      'ASP.NET Core Web API',
      'REST APIs',
      'Entity Framework Core',
      'LINQ',
      'ASP.NET MVC',
    ],
    frontend: ['JavaScript ES6+', 'TypeScript', 'React', 'HTML5', 'CSS3'],
    database: [
      'SQL Server',
      'MySQL',
      'PostgreSQL',
      'SQL Queries',
      'Joins',
      'Aggregations',
      'CRUD',
      'Query Optimization',
    ],
    tools: [
      'Git',
      'GitHub',
      'Visual Studio',
      'VS Code',
      'Postman',
      'IIS',
      'Azure CI/CD Pipeline',
      'JIRA',
    ],
    otherStrengths: [
      'Enterprise application development',
      'API Development',
      'Full-Stack Development',
      'Production Debugging',
      'Troubleshooting',
      'Root Cause Analysis',
      'Production Support',
      'Customer Issue Resolution',
      'Agile Methodology',
      'Clean Architecture',
    ],
  },
  achievements: [
    'Developed and enhanced enterprise dashboard features on Bold BI, an enterprise analytics platform at Syncfusion Software Pvt. Ltd.',
    'Resolved 30+ production and customer-reported issues across enterprise deployments.',
    'Worked across Grid, Chart, Pivot, Tree Map, and Filter visualization components.',
    'Diagnosed rendering problems, export failures, data inconsistencies, and UI issues.',
    'Participated in production support, release engineering, and hotfix activities.',
    'Built production modules with C#, ASP.NET Core, Web API, JavaScript, TypeScript, EF Core, LINQ, and SQL Server.',
  ],
};

export const DEFAULT_JOB_EXPECTATIONS: JobExpectations = {
  primaryTitles: [
    '.NET Developer',
    'ASP.NET Core Developer',
    'C# Developer',
    '.NET Full Stack Developer',
    'Full Stack .NET Developer',
    'Software Engineer',
    'Software Developer',
    'Backend Developer — .NET',
    'ASP.NET Core Web API Developer',
  ],
  relatedTitles: [
    'Software Engineer — Microsoft Technologies',
    'Full Stack Engineer — C# and React',
  ],
  candidateExperienceYears: 3.5,
  targetMinYears: 2,
  targetMaxYears: 5,
  currentCtcLpa: 6,
  expectedCtcLpa: 10,
  preferredMinLpa: 9,
  preferredMaxLpa: 12,
  currency: 'INR',
  preferredLocations: ['Chennai', 'Bangalore', 'Hyderabad', 'Kerala'],
  workModes: ['Onsite', 'Hybrid', 'Remote'],
  employmentType: 'Full-time',
  availability: 'Immediate Joiner',
  includeUndisclosedSalary: true,
  notes:
    'Prioritize ₹9–12 LPA roles (include relevant ₹6–8 LPA roles; consider 1–6 yrs when genuinely relevant). Focus on .NET / ASP.NET Core / C# / React / SQL Server across India. Exclude unrelated Java-only, Python-only, PHP, fresher-only, or significantly senior architect roles.',
};

export const DEFAULT_SOURCE_CONFIG: SourceToggleConfig = {
  apify: {
    enabled: true,
    platforms: {
      linkedin: {
        enabled: true,
        actorId: 'bebity~linkedin-jobs-scraper',
        label: 'LinkedIn Jobs',
        pricingEstimate: 'Pay-per-event (~$0.001–$0.002 / job on Apify)',
        verifiedSchemaNote:
          'Verified Apify Store input: titles[], locations[], rows, publishedAt (no LinkedIn login/cookies required).',
      },
      naukri: {
        enabled: true,
        actorId: 'muhammetakkurtt~naukri-job-scraper',
        label: 'Naukri (India)',
        pricingEstimate: 'Pay-per-event ($0.0015 standard / $0.003 detailed)',
        verifiedSchemaNote:
          'Verified Apify Store input: jobBoard="naukri", keyword, location, cities[], experience, fetchDetails=true.',
      },
      indeed: {
        enabled: true,
        actorId: 'misceres~indeed-scraper',
        label: 'Indeed India',
        pricingEstimate: 'Pay-per-event (~$0.003–$0.006 / job)',
        verifiedSchemaNote:
          'Verified Apify Store input: position, location, country="IN", maxItemsPerSearch, parseCompanyDetails.',
      },
    },
    jobTitles: [
      '.NET Developer',
      'ASP.NET Core Developer',
      '.NET Full Stack Developer',
    ],
    locations: ['Chennai', 'Bangalore', 'Hyderabad', 'Kerala'],
    experienceYears: 3.5,
    postedWithinDays: 30,
    maxResultsPerSource: 15,
  },
  includeMockDemo: false,
};

export const DEFAULT_THEME_PREFERENCES: ThemePreferences = {
  theme: 'anime-cyberpunk',
  reducedMotion: false,
};

export const THEME_PRESETS: Array<{
  id: ThemeId;
  name: string;
  subtitle: string;
  swatches: [string, string, string];
}> = [
  {
    id: 'anime-cyberpunk',
    name: 'Anime Cyberpunk',
    subtitle: 'Midnight navy, charcoal obsidian, electric blue & cyan rim lighting',
    swatches: ['#070B14', '#3B82F6', '#22D3EE'],
  },
  {
    id: 'hollywood-cinematic',
    name: 'Hollywood Cinematic',
    subtitle: 'Theatrical obsidian black, warm charcoal & brushed cinema gold',
    swatches: ['#080706', '#D4AF37', '#F59E0B'],
  },
  {
    id: 'anime-scifi',
    name: 'Anime Sci-Fi',
    subtitle: 'Cosmic deep indigo, holographic glass panels & orbital violet-cyan',
    swatches: ['#08091A', '#818CF8', '#38BDF8'],
  },
  {
    id: 'minimal-dark',
    name: 'Minimal Dark',
    subtitle: 'Restrained dark SaaS slate with high-contrast analytical clarity',
    swatches: ['#090C12', '#64748B', '#38BDF8'],
  },
];

export const AI_PROVIDER_META: Record<
  AiProviderId,
  {
    name: string;
    secretEnvVar: string;
    subscriptionNote: string;
  }
> = {
  gemini: {
    name: 'Google Gemini',
    secretEnvVar: 'GEMINI_API_KEY',
    subscriptionNote:
      'Uses GEMINI_API_KEY from Settings → Secrets. Google AI Pro consumer web plans are separate from Gemini Developer API billing.',
  },
  openai: {
    name: 'OpenAI',
    secretEnvVar: 'OPENAI_API_KEY',
    subscriptionNote:
      'Requires OPENAI_API_KEY and funded OpenAI API platform billing. ChatGPT Plus/Pro consumer subscriptions do NOT include API credits.',
  },
  claude: {
    name: 'Anthropic Claude',
    secretEnvVar: 'ANTHROPIC_API_KEY',
    subscriptionNote:
      'Requires ANTHROPIC_API_KEY and funded Anthropic Console API credits. Claude Pro consumer subscriptions do NOT include API credits.',
  },
};

export const AI_PROVIDER_MODELS: Record<
  AiProviderId,
  AiProviderModelOption[]
> = {
  gemini: [
    {
      id: 'gemini-4-hydrogen',
      label: 'gemini-4-hydrogen (Primary Reasoning)',
      inputPer1MUsd: 0.15,
      outputPer1MUsd: 0.6,
      tierNote: 'Free-tier quota eligible or pay-as-you-go API key',
    },
    {
      id: 'gemini-3.5-flash-lite',
      label: 'gemini-3.5-flash-lite (Fast High-Throughput)',
      inputPer1MUsd: 0.075,
      outputPer1MUsd: 0.3,
      tierNote: 'Fast low-cost structured evaluation model',
    },
  ],
  openai: [
    {
      id: 'gpt-4o-mini',
      label: 'gpt-4o-mini (Cost-Efficient Structured)',
      inputPer1MUsd: 0.15,
      outputPer1MUsd: 0.6,
      tierNote: 'Low-cost OpenAI API model with strict json_schema',
    },
    {
      id: 'gpt-4.1-mini',
      label: 'gpt-4.1-mini (Balanced Rubric Precision)',
      inputPer1MUsd: 0.4,
      outputPer1MUsd: 1.6,
      tierNote: 'Higher rubric accuracy at moderate API cost',
    },
    {
      id: 'gpt-4o',
      label: 'gpt-4o (Flagship Reasoning)',
      inputPer1MUsd: 2.5,
      outputPer1MUsd: 10.0,
      tierNote: 'Premium API tier — monitor monthly cap closely',
    },
  ],
  claude: [
    {
      id: 'claude-3-5-haiku-latest',
      label: 'claude-3-5-haiku-latest (Fast & Economical)',
      inputPer1MUsd: 0.8,
      outputPer1MUsd: 4.0,
      tierNote: 'Economical Anthropic Messages API model',
    },
    {
      id: 'claude-sonnet-4-20250514',
      label: 'claude-sonnet-4-20250514 (High-Precision)',
      inputPer1MUsd: 3.0,
      outputPer1MUsd: 15.0,
      tierNote: 'High-accuracy enterprise evaluation tier',
    },
    {
      id: 'claude-3-5-sonnet-latest',
      label: 'claude-3-5-sonnet-latest (Balanced)',
      inputPer1MUsd: 3.0,
      outputPer1MUsd: 15.0,
      tierNote: 'Balanced Anthropic Messages API model',
    },
  ],
};

export const DEFAULT_AI_PROVIDER_CONFIG: AiProviderRoutingConfig = {
  primaryProvider: 'gemini',
  fallbackProvider1: 'openai',
  fallbackProvider2: 'claude',
  allowFallbackOnFailure: true,
  providers: {
    gemini: {
      model: 'gemini-4-hydrogen',
      spendingAuthorized: true,
      monthlyBudgetUsd: 5.0,
    },
    openai: {
      model: 'gpt-4o-mini',
      spendingAuthorized: false,
      monthlyBudgetUsd: 5.0,
    },
    claude: {
      model: 'claude-3-5-haiku-latest',
      spendingAuthorized: false,
      monthlyBudgetUsd: 5.0,
    },
  },
};

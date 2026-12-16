import type {
  DiscoveredJob,
  JobExpectations,
  SourceAdapterStatus,
  SourceToggleConfig,
} from '../../src/types.ts';
import type { JobSourceAdapter, SourceCollectionOutcome } from './types.ts';
import { buildJobFingerprint } from './normalizer.ts';

const DEMO_INDIA_JOBS: Array<Omit<DiscoveredJob, 'fingerprint'>> = [
  {
    id: 'demo-chennai-01',
    title: 'Senior .NET Full Stack Developer (ASP.NET Core + React)',
    company: 'Kaveri Cloud Analytics (Demo)',
    companyType: 'Enterprise SaaS',
    location: 'Chennai, Tamil Nadu',
    workMode: 'Hybrid',
    experienceRequirement: '3–5 years',
    minYearsRequired: 3,
    maxYearsRequired: 5,
    salaryText: '₹10–12 LPA',
    salaryMinLpa: 10,
    salaryMaxLpa: 12,
    salaryDisclosed: true,
    postedAt: '2026-12-14',
    sourceId: 'mock_demo',
    sourceName: 'Mock Demo (India .NET)',
    applyUrl: 'https://example.com/demo/kaveri-dotnet-react',
    requiredSkills: [
      'C#',
      '.NET',
      'ASP.NET Core Web API',
      'Entity Framework Core',
      'LINQ',
      'SQL Server',
      'React',
      'TypeScript',
    ],
    preferredSkills: ['PostgreSQL', 'Azure CI/CD Pipeline', 'Query Optimization'],
    responsibilities: [
      'Develop high-volume analytics dashboard APIs in ASP.NET Core and EF Core.',
      'Build interactive grid, chart, and filter UI modules using React and TypeScript.',
      'Investigate production bottlenecks, optimize SQL Server queries, and ship hotfixes.',
    ],
    rawDescription: `Kaveri Cloud Analytics (Demo) is hiring a Senior .NET Full Stack Developer in Chennai (Hybrid).
Salary: ₹10–12 LPA. Experience: 3–5 years.
Required: C#, .NET, ASP.NET Core Web API, Entity Framework Core, LINQ, SQL Server, React, TypeScript.
Responsibilities: Build enterprise analytics dashboards, troubleshoot customer production issues, optimize SQL Server queries and joins, and collaborate in Agile sprints.`,
    collectionOrigin: 'mock_demo',
    verificationStatus: 'Mock Demonstration',
    verificationDetail: 'Demonstration sample only — not a live external listing.',
  },
  {
    id: 'demo-blr-02',
    title: 'ASP.NET Core Web API Developer',
    company: 'Nandi FinServe Tech (Demo)',
    companyType: 'Product',
    location: 'Bangalore, Karnataka',
    workMode: 'Hybrid',
    experienceRequirement: '2–5 years',
    minYearsRequired: 2,
    maxYearsRequired: 5,
    salaryText: '₹9–11.5 LPA',
    salaryMinLpa: 9,
    salaryMaxLpa: 11.5,
    salaryDisclosed: true,
    postedAt: '2026-12-13',
    sourceId: 'mock_demo',
    sourceName: 'Mock Demo (India .NET)',
    applyUrl: 'https://example.com/demo/nandi-aspnet-webapi',
    requiredSkills: [
      'C#',
      'ASP.NET Core',
      'ASP.NET Core Web API',
      'REST APIs',
      'Entity Framework Core',
      'SQL Server',
    ],
    preferredSkills: ['PostgreSQL', 'IIS', 'Azure CI/CD Pipeline', 'Clean Architecture'],
    responsibilities: [
      'Architect clean REST APIs in ASP.NET Core following Clean Architecture principles.',
      'Tune SQL Server joins, aggregations, and EF Core LINQ projections.',
      'Own production root cause analysis and release stability on IIS / Azure.',
    ],
    rawDescription: `Nandi FinServe Tech (Demo) seeks an ASP.NET Core Web API Developer in Bangalore (Hybrid).
Compensation: ₹9–11.5 LPA. Experience: 2–5 years.
Mandatory: C#, ASP.NET Core Web API, REST APIs, EF Core, SQL Server.
Preferred: PostgreSQL, IIS, Azure CI/CD, Clean Architecture, root cause analysis.`,
    collectionOrigin: 'mock_demo',
    verificationStatus: 'Mock Demonstration',
    verificationDetail: 'Demonstration sample only — not a live external listing.',
  },
  {
    id: 'demo-hyd-03',
    title: '.NET Full Stack Engineer (C#, MVC & React)',
    company: 'Deccan Enterprise Systems (Demo)',
    companyType: 'IT Services',
    location: 'Hyderabad, Telangana',
    workMode: 'Onsite',
    experienceRequirement: '3–6 years',
    minYearsRequired: 3,
    maxYearsRequired: 6,
    salaryText: 'Undisclosed',
    salaryMinLpa: null,
    salaryMaxLpa: null,
    salaryDisclosed: false,
    postedAt: '2026-12-12',
    sourceId: 'mock_demo',
    sourceName: 'Mock Demo (India .NET)',
    applyUrl: 'https://example.com/demo/deccan-dotnet-mvc',
    requiredSkills: [
      'C#',
      '.NET',
      'ASP.NET MVC',
      'ASP.NET Core Web API',
      'SQL Server',
      'JavaScript ES6+',
      'React',
    ],
    preferredSkills: ['MySQL', 'JIRA', 'Production Support'],
    responsibilities: [
      'Maintain and enhance enterprise web modules in ASP.NET MVC, Web API, and React.',
      'Provide L3 production support, debug customer defects, and deliver timely patches.',
    ],
    rawDescription: `Deccan Enterprise Systems (Demo) is hiring a .NET Full Stack Engineer in Hyderabad (Onsite).
Salary: Undisclosed. Experience: 3–6 years.
Skills: C#, .NET, ASP.NET MVC, ASP.NET Core Web API, SQL Server, JavaScript ES6+, React, JIRA, production debugging.`,
    collectionOrigin: 'mock_demo',
    verificationStatus: 'Mock Demonstration',
    verificationDetail: 'Demonstration sample only — not a live external listing.',
  },
  {
    id: 'demo-kerala-04',
    title: 'Software Developer — Microsoft Technologies',
    company: 'Malabar Digital Solutions (Demo)',
    companyType: 'Product',
    location: 'Kochi, Kerala',
    workMode: 'Remote',
    experienceRequirement: '2–4 years',
    minYearsRequired: 2,
    maxYearsRequired: 4,
    salaryText: '₹7–8.5 LPA',
    salaryMinLpa: 7,
    salaryMaxLpa: 8.5,
    salaryDisclosed: true,
    postedAt: '2026-12-11',
    sourceId: 'mock_demo',
    sourceName: 'Mock Demo (India .NET)',
    applyUrl: 'https://example.com/demo/malabar-ms-tech',
    requiredSkills: [
      'C#',
      '.NET',
      'ASP.NET Core',
      'Entity Framework Core',
      'SQL Server',
      'HTML5',
      'CSS3',
    ],
    preferredSkills: ['TypeScript', 'React', 'GitHub'],
    responsibilities: [
      'Build RESTful backend modules in .NET Core and EF Core.',
      'Collaborate with UI engineers on responsive TypeScript and React views.',
    ],
    rawDescription: `Malabar Digital Solutions (Demo) in Kochi, Kerala (Remote option) is hiring a Software Developer — Microsoft Technologies.
Salary: ₹7–8.5 LPA. Experience: 2–4 years.
Stack: C#, .NET, ASP.NET Core, EF Core, SQL Server, HTML5, CSS3, TypeScript, React.`,
    collectionOrigin: 'mock_demo',
    verificationStatus: 'Mock Demonstration',
    verificationDetail: 'Demonstration sample only — not a live external listing.',
  },
];

export class MockDemoAdapter implements JobSourceAdapter {
  readonly id = 'mock_demo' as const;
  readonly name = 'Mock Demonstration Dataset';

  getStatus(): SourceAdapterStatus {
    return {
      id: this.id,
      name: this.name,
      category: 'Test & Simulation',
      state: 'demo_only',
      configured: true,
      requiresCredentials: false,
      credentialEnvVars: [],
      message:
        'Explicitly labeled demonstration jobs (Chennai, Bangalore, Hyderabad, Kerala) for testing Gemini matching without live portal credentials.',
    };
  }

  async testConnection(): Promise<SourceAdapterStatus> {
    return {
      ...this.getStatus(),
      lastTestedAt: new Date().toISOString(),
    };
  }

  async collect(
    _expectations: JobExpectations,
    config: SourceToggleConfig
  ): Promise<SourceCollectionOutcome> {
    if (!config.includeMockDemo) {
      return {
        sourceId: this.id,
        sourceName: this.name,
        status: 'skipped',
        jobs: [],
        message: 'Mock demonstration listings excluded (live sources only).',
      };
    }

    const jobs: DiscoveredJob[] = DEMO_INDIA_JOBS.map((item) => ({
      ...item,
      fingerprint: buildJobFingerprint(item.company, item.title),
    }));

    return {
      sourceId: this.id,
      sourceName: this.name,
      status: 'success',
      jobs,
      message: `Loaded ${jobs.length} explicitly labeled Mock Demonstration India .NET roles.`,
    };
  }
}

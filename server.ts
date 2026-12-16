import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AiServiceError } from './server/ai/errors.ts';
import { getAiProviderStatus } from './server/ai/providerFactory.ts';
import {
  getProvidersOverview,
  routeBatchJobEvaluation,
  routeSingleJobEvaluation,
  testProviderConnection,
} from './server/ai/providerRouter.ts';
import {
  collectAndVerifyJobs,
  runAiJobHunt,
} from './server/hunt/orchestrator.ts';
import { getAdapterById, getAllSourceStatuses } from './server/sources/registry.ts';
import type {
  AiProviderId,
  AiProviderRoutingConfig,
  AnalyzeBatchResponse,
  DiscoveredJob,
  JobExpectations,
  JobSourceId,
  SourceToggleConfig,
  StaticCandidateProfile,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/ai/status', (_req, res) => {
    res.json(getAiProviderStatus());
  });

  app.get('/api/ai/providers/status', (_req, res) => {
    res.json(getProvidersOverview());
  });

  app.post('/api/ai/providers/config', (req, res) => {
    const routing = req.body?.routing as
      | Partial<AiProviderRoutingConfig>
      | undefined;
    res.json(getProvidersOverview(routing));
  });

  app.post(
    '/api/ai/providers/test',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const providerId = req.body?.providerId as AiProviderId | undefined;
        const routing = req.body?.routing as
          | Partial<AiProviderRoutingConfig>
          | undefined;
        if (
          !providerId ||
          !['gemini', 'openai', 'claude'].includes(providerId)
        ) {
          throw new AiServiceError(
            'Valid providerId (gemini | openai | claude) is required.',
            400,
            'INVALID_PROVIDER_ID'
          );
        }
        const result = await testProviderConnection(providerId, routing);
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/sources/status', (_req, res) => {
    res.json({ sources: getAllSourceStatuses() });
  });

  app.post(
    '/api/sources/test',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const sourceId = req.body?.sourceId as JobSourceId | undefined;
        const sourceConfig = req.body?.sourceConfig as
          | SourceToggleConfig
          | undefined;
        if (!sourceId) {
          throw new AiServiceError('sourceId is required.', 400, 'MISSING_SOURCE_ID');
        }
        const adapter = getAdapterById(sourceId);
        if (!adapter) {
          throw new AiServiceError(
            `Unknown source adapter: ${sourceId}`,
            404,
            'UNKNOWN_SOURCE'
          );
        }
        const status = await adapter.testConnection(sourceConfig);
        res.json({ status });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/hunt/collect',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const expectations = req.body?.expectations as
          | JobExpectations
          | undefined;
        const sourceConfig = req.body?.sourceConfig as
          | SourceToggleConfig
          | undefined;
        const previouslySeenFingerprints = Array.isArray(
          req.body?.previouslySeenFingerprints
        )
          ? (req.body.previouslySeenFingerprints as string[])
          : [];

        if (!expectations || !sourceConfig) {
          throw new AiServiceError(
            'expectations and sourceConfig are required.',
            400,
            'INVALID_COLLECT_INPUT'
          );
        }

        const result = await collectAndVerifyJobs({
          expectations,
          sourceConfig,
          previouslySeenFingerprints,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/hunt/analyze-batch',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const profile = req.body?.profile as StaticCandidateProfile | undefined;
        const expectations = req.body?.expectations as
          | JobExpectations
          | undefined;
        const jobs = Array.isArray(req.body?.jobs)
          ? (req.body.jobs as DiscoveredJob[]).slice(0, 3)
          : [];
        const aiConfig = req.body?.aiConfig as
          | Partial<AiProviderRoutingConfig>
          | undefined;

        if (!profile || !expectations || jobs.length === 0) {
          throw new AiServiceError(
            'profile, expectations, and a non-empty jobs array (max 3) are required.',
            400,
            'INVALID_BATCH_INPUT'
          );
        }

        const batchExec = await routeBatchJobEvaluation({
          profile,
          expectations,
          jobs,
          routingOverride: aiConfig,
        });

        const responsePayload: AnalyzeBatchResponse = {
          results: batchExec.items,
          succeededCount: batchExec.items.filter((i) => i.ok).length,
          failedCount: batchExec.items.filter((i) => !i.ok).length,
          providerUsed: batchExec.providerUsed,
          modelUsed: batchExec.modelUsed,
          tokenUsage: batchExec.tokenUsage,
          processingDurationMs: batchExec.processingDurationMs,
          estimatedCostUsd: batchExec.estimatedCostUsd,
          notice: batchExec.notice,
        };
        res.json(responsePayload);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/hunt/run',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const profile = req.body?.profile as StaticCandidateProfile | undefined;
        const expectations = req.body?.expectations as
          | JobExpectations
          | undefined;
        const sourceConfig = req.body?.sourceConfig as
          | SourceToggleConfig
          | undefined;
        const aiConfig = req.body?.aiConfig as
          | Partial<AiProviderRoutingConfig>
          | undefined;
        const previouslySeenFingerprints = Array.isArray(
          req.body?.previouslySeenFingerprints
        )
          ? (req.body.previouslySeenFingerprints as string[])
          : [];

        if (!profile || !expectations || !sourceConfig) {
          throw new AiServiceError(
            'profile, expectations, and sourceConfig are required.',
            400,
            'INVALID_HUNT_INPUT'
          );
        }

        const result = await runAiJobHunt({
          profile,
          expectations,
          sourceConfig,
          aiConfig,
          previouslySeenFingerprints,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/hunt/evaluate-job',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const profile = req.body?.profile as StaticCandidateProfile | undefined;
        const expectations = req.body?.expectations as
          | JobExpectations
          | undefined;
        const job = req.body?.job as DiscoveredJob | undefined;
        const aiConfig = req.body?.aiConfig as
          | Partial<AiProviderRoutingConfig>
          | undefined;

        if (!profile || !expectations || !job) {
          throw new AiServiceError(
            'profile, expectations, and job are required.',
            400,
            'INVALID_EVAL_INPUT'
          );
        }

        const analyzed = await routeSingleJobEvaluation({
          profile,
          expectations,
          job,
          routingOverride: aiConfig,
        });
        res.json(analyzed);
      } catch (err) {
        next(err);
      }
    }
  );

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
      });
      return;
    }
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(500).json({ error: message, code: 'INTERNAL_ERROR' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`SOLO JOB HUNTER server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

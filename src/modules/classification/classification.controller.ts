import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../lib/errors';
import { startTimer } from '../../lib/timer';
import type { ClassificationService } from './classification.service';
import { type ClassifyBatchRequest, type ClassifyRequest, isBatchBody } from './classification.schema';

export class ClassificationController {
  constructor(private readonly service: ClassificationService) {}

  classify = async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (isBatchBody(req.body)) {
        await this.classifyBatch(req, res);
        return;
      }

      const { category, confidence, confidenceSource, reason, meta } = await this.service.classify(
        req.body as ClassifyRequest,
        req.log,
      );

      res.setHeader('x-ai-latency-ms', String(meta.aiLatencyMs));
      res.setHeader('x-cache', meta.cached ? 'HIT' : 'MISS');
      res.status(200).json({
        data: { category, confidence, confidenceSource, reason },
        meta: { requestId: req.id, ...meta },
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * Always answers 200 with one entry per text, in the order they were sent.
   * Each entry has status "ok" or "error", so one bad item does not hide the
   * rest; meta.failed tells the client whether anything needs a retry.
   */
  private async classifyBatch(req: Request, res: Response) {
    const { texts } = req.body as ClassifyBatchRequest;
    const elapsed = startTimer();
    const results = await this.service.classifyMany(texts, req.log);

    let model: string | null = null;
    let cacheHits = 0;
    let aiLatencyMs = 0;

    const data = results.map((item) => {
      if (!item.ok) {
        const error =
          item.error instanceof AppError
            ? { code: item.error.code, message: item.error.message }
            : { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side' };
        if (!(item.error instanceof AppError)) req.log.error({ err: item.error, batchIndex: item.index }, 'batch item failed');
        return { index: item.index, status: 'error' as const, error };
      }

      const { category, confidence, confidenceSource, reason, meta } = item.result;
      model ??= meta.model;
      if (meta.cached) cacheHits++;
      aiLatencyMs += meta.aiLatencyMs;
      return { index: item.index, status: 'ok' as const, category, confidence, confidenceSource, reason, cached: meta.cached };
    });

    const failed = data.filter((d) => d.status === 'error').length;
    const durationMs = elapsed();

    res.setHeader('x-ai-latency-ms', String(Math.round(aiLatencyMs * 100) / 100));
    res.status(200).json({
      data,
      meta: {
        requestId: req.id,
        provider: this.service.providerName,
        model,
        promptVersion: this.service.promptVersion,
        count: data.length,
        succeeded: data.length - failed,
        failed,
        cacheHits,
        durationMs,
      },
    });
  }
}

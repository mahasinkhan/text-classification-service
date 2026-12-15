import type { NextFunction, Request, Response } from 'express';
import type { ClassificationService } from './classification.service';
import type { ClassifyRequest } from './classification.schema';

export class ClassificationController {
  constructor(private readonly service: ClassificationService) {}

  classify = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { category, confidence, confidenceSource, reason, meta } = await this.service.classify(
        req.body as ClassifyRequest,
        req.log,
      );

      res.setHeader('x-ai-latency-ms', String(meta.aiLatencyMs));
      res.status(200).json({
        data: { category, confidence, confidenceSource, reason },
        meta: { requestId: req.id, ...meta },
      });
    } catch (err) {
      next(err);
    }
  };
}

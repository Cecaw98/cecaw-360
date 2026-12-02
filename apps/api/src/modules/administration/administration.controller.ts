import type { ProjectTaskQuery } from '@cecaw/shared';
import type {
  ProjectTaskCreate,
  ProjectTaskUpdate,
  ThresholdCode,
  ThresholdUpdate,
} from '@cecaw/shared';
import type { FastifyRequest } from 'fastify';
import { unauthenticated } from '../../lib/errors.js';
import type { AdministrationService } from './administration.service.js';
function userOf(req: FastifyRequest) {
  if (!req.auth) throw unauthenticated();
  return req.auth;
}
function metaOf(req: FastifyRequest) {
  return { requestId: req.id, ipAddress: req.ip };
}
export class AdministrationController {
  constructor(private readonly service: AdministrationService) {}
  thresholds = () => this.service.thresholds();
  updateThreshold = (
    req: FastifyRequest<{ Params: { code: ThresholdCode }; Body: ThresholdUpdate }>,
  ) => this.service.updateThreshold(userOf(req), req.params.code, req.body, metaOf(req));
  listTasks = (req: FastifyRequest<{ Querystring: ProjectTaskQuery }>) =>
    this.service.listTasks(req.query);
  taskStats = (req: FastifyRequest<{ Querystring: ProjectTaskQuery }>) =>
    this.service.taskStats(req.query);
  createTask = (req: FastifyRequest<{ Body: ProjectTaskCreate }>) =>
    this.service.createTask(userOf(req), req.body, metaOf(req));
  updateTask = (req: FastifyRequest<{ Params: { id: string }; Body: ProjectTaskUpdate }>) =>
    this.service.updateTask(userOf(req), req.params.id, req.body, metaOf(req));
}

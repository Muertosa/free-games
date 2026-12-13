import {WorkerEntrypoint} from 'cloudflare:workers';
import worker from './worker.mjs';
export class NewsClock extends WorkerEntrypoint {
  async run(scheduledTime){
    return worker.scheduled({scheduledTime},this.env)
  }
}

import {WorkerEntrypoint} from 'cloudflare:workers';
import {scheduled} from './backup.mjs';
export {GiveawayPush} from './push.mjs';
export {default,GameLibrary} from './worker.mjs';

// A named service binding. No HTTP endpoint or backup data exposed to the clock.
export class BackupClock extends WorkerEntrypoint {
  async run(){
    await scheduled({scheduledTime:Date.now()},this.env);
  }
}

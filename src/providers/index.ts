import type { Ats } from '../types.js';
import { ashby } from './ashby.js';
import { bamboohr } from './bamboohr.js';
import type { Provider } from './common.js';
import { greenhouse } from './greenhouse.js';
import { lever } from './lever.js';
import { recruitee } from './recruitee.js';
import { smartrecruiters } from './smartrecruiters.js';
import { workable } from './workable.js';

export const providers: Record<Ats, Provider> = { greenhouse, lever, ashby, smartrecruiters, workable, recruitee, bamboohr };

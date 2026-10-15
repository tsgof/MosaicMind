import { ProviderError } from '../providers/errors';
import type { StructuredProvider, StructuredRequest } from './pipeline';
export type MockProviderMode='success'|'malformed'|'invalid_schema'|'timeout'|'rate_limit'|'partial_failure';
export class MockStructuredProvider implements StructuredProvider {
  readonly calls:StructuredRequest[]=[];
  constructor(private readonly mode:MockProviderMode='success',private readonly outputs:Partial<Record<StructuredRequest['stage'],unknown>>={}){}
  async analyze(input:StructuredRequest):Promise<{json:string;model:string}>{
    this.calls.push(input);
    if(this.mode==='timeout')return new Promise(()=>{});
    if(this.mode==='rate_limit'||(this.mode==='partial_failure'&&input.stage==='relations'))throw new ProviderError('rate_limit','Provider 限流，请稍后重试。',429);
    if(this.mode==='malformed')return{json:'```json\n{}\n```',model:'mock'};
    if(this.mode==='invalid_schema')return{json:'{"summary":42}',model:'mock'};
    const defaults={summarize:{summary:'模拟摘要',keywords:['模拟']},entities:{entities:[],evidence:[]},relations:{relations:[]}};
    return{json:JSON.stringify(this.outputs[input.stage]??defaults[input.stage]),model:'mock'};
  }
}

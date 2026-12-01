import type { Msg } from '../../agent'
import { Applied, Candidates, Confirm, Label, Options, Progress, Publish, Suggestion, TextMsg } from './Cards'

export function Message({ m }: { m: Msg }) {
  switch (m.kind) {
    case 'text': return <TextMsg m={m} />
    case 'label': return <Label m={m} />
    case 'suggestion': return <Suggestion m={m} />
    case 'options': return <Options m={m} />
    case 'confirm': return <Confirm m={m} />
    case 'progress': return <Progress m={m} />
    case 'cands': return <Candidates m={m} />
    case 'dsp': return <Applied m={m} />
    case 'publish': return <Publish m={m} />
  }
}

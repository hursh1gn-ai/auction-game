import { useParams } from 'react-router';
import { Results } from '../components/Results.tsx';

export function MatchPage() {
  const { matchId = '' } = useParams();
  return <Results key={matchId} matchId={matchId} />;
}

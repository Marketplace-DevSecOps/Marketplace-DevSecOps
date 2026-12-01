import { ErrorState } from '../src/components/AsyncState';
import { Screen } from '../src/components/Screen';
import { ActionLink } from '../src/components/ActionLink';

export default function InvalidLinkScreen() {
  return <Screen>
    <ErrorState title="Lien invalide" message="Ce lien ne correspond pas à une destination autorisée." />
    <ActionLink href="/" label="Revenir au catalogue" replace />
  </Screen>;
}

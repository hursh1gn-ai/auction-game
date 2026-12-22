import { APP_NAME } from '@auction/shared';
import { GavelIcon } from './icons.tsx';

const [first, ...rest] = APP_NAME.split(' ');

export function Brand() {
  return (
    <span className="flex items-center gap-2.5 leading-none font-bold tracking-wide uppercase">
      <span className="text-[#c98bff] drop-shadow-[0_0_0.4rem_#c98bff]">
        <GavelIcon className="size-9" />
      </span>
      <span>
        <span className="block text-neon">{first}</span>{' '}
        <span className="block text-[#cf9bff]">{rest.join(' ')}</span>
      </span>
    </span>
  );
}

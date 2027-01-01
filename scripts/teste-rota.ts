// Teste da navegação (0.2.3): a rota vai sendo consumida e detecta quando sai do caminho.
import { makeLine, offLimit, snap, split } from '../src/modules/maps/progress';
const ok = (n: string, c: boolean) => console.log(`${n}: ${c ? 'ok' : 'FALHOU'}`);
// Rota em L de ~2,2 km: sobe 1,1 km e vira para leste
const l = makeLine([-49, -16, -49, -15.99, -48.99, -15.99]);
const a = snap(l, -15.995, -49.0002)!;
ok('r1. no meio da primeira reta: metade feita', Math.abs(a.along - 556) < 20 && a.off < 30);
const b = snap(l, -15.99, -48.995, a.seg)!;
const [feito, falta] = split(l, b);
ok('r2. depois da curva: o trecho feito inclui a curva', b.seg === 1 && feito.length === 3 && falta.length === 2);
ok('r3. falta menos depois de andar', l.total - b.along < l.total - a.along);
const c = snap(l, -15.98, -49.005, b.seg)!;
ok('r4. 1 km fora da rota: saiu do caminho', c.off > offLimit('car', 10));
const d = snap(l, -15.9951, -49.0001, b.seg)!;
ok('r5. a 15 m da rota: não conta como fora', d.off < offLimit('foot', 10));

// Locais compartilhados (0.2.4): quem marcou renomeia, muda ou apaga, e muda no mapa de quem aceitou
import { reconcileShared } from '../src/modules/maps/storage';
const pts = [{ id: 'a', name: 'Meu', lat: 1, lon: 1 }, { id: 'b', name: 'Casa mãe', lat: 2, lon: 2, alert: true, r: 250, src: '5:x' }];
const acc = { key: '5:x', from: 5, fromName: 'Ana', id: 'x', name: 'Casa da mãe', lat: 2, lon: 2.1, r: 500, state: 'accepted' as const };
const off = { key: '5:y', from: 5, fromName: 'Ana', id: 'y', name: 'Trabalho', lat: 3, lon: 3, r: 250, state: 'offer' as const };
const r6 = reconcileShared(pts, [acc, off]);
ok('r6. renomeado por quem marcou: muda aqui, e a oferta nova aparece', r6.points[1].name === 'Casa da mãe' && r6.points[1].r === 500 && r6.offers.length === 1 && r6.points[0].name === 'Meu');
const r7 = reconcileShared(pts, [{ ...acc, del: true }]);
ok('r7. apagado por quem marcou: some daqui', r7.points.length === 1 && r7.gone.includes('5:x'));
const r8 = reconcileShared(pts, []);
ok('r8. sem novidade: nada muda', !r8.changed && r8.points.length === 2);

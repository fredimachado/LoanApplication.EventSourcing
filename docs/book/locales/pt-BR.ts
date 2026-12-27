import type { BookLocale } from './types.ts'

export default {
  site: 'pt-BR',
  file: 'pt-BR',
  lang: 'pt-BR',

  title: 'Loan Application',
  subtitle: 'Aprenda event sourcing acompanhando um pedido de empréstimo',
  author: 'Fredi Machado',
  coverCredit: 'e o Claude, que digitou quase tudo',
  description:
    'Um pequeno balcão de empréstimos feito com .NET. Cada pedido é uma lista de eventos no KurrentDB, e cada etapa ' +
    'mostra uma ideia por trás do event sourcing.',
  keywords: ['event sourcing', 'KurrentDB', 'EventStoreDB', '.NET', 'Aspire', 'assinaturas', 'modelos de leitura', 'SignalR'],
  thanks: `
<p>Quero agradecer à minha esposa, Mariana, o amor da minha vida, por estar sempre ao meu lado nos melhores e nos
piores momentos, mesmo quando priorizei minha carreira e não consegui dar a ela toda a atenção e o apoio de que ela
precisava.</p>
<p>Isabella (16) e Rafaella (11), amo muito vocês duas. Vocês são o motivo pelo qual a mãe de vocês e eu trabalhamos
tanto e fazemos o nosso melhor para dar a vocês a melhor educação e guiá-las para que sejam a melhor versão de vocês
mesmas.</p>`,
  aboutAuthor: {
    title: 'Sobre o autor',
    html: `
<p>Fredi Machado é engenheiro de software e mora em Queensland, na Austrália. Marido, pai, apaixonado por eletrônica
e guitarrista, Fredi é fascinado por tecnologia e astronomia.</p>
<p>No Loan Application, Fredi reduz o event sourcing a quatro programas pequenos e um event store, e este livro
acompanha os eventos por eles.</p>
<p>Site: <a href="https://fredimachado.com">fredimachado.com</a><br>
GitHub: <a href="https://github.com/fredimachado">github.com/fredimachado</a></p>`,
  },
  backCover: {
    heading: 'Acompanhe um pedido de empréstimo, evento por evento.',
    html: `
<p>O Loan Application é um pequeno balcão de empréstimos feito com .NET. Um pedido chega, uma verificação de crédito dá a
ele um score, e ele é aprovado, negado ou passado para uma pessoa. Nada é sobrescrito: cada etapa acrescenta um evento
ao histórico do pedido no KurrentDB, e este livro mostra como quatro programas pequenos trabalham só com esse
histórico.</p>
<ul>
<li>Event sourcing do zero: streams, revisões e replay</li>
<li>Assinaturas persistentes e catch-up, e quando usar cada uma</li>
<li>Telas montadas a partir de eventos e atualizadas ao vivo</li>
<li>Duas pessoas decidindo ao mesmo tempo, eventos repetidos e partes que falham</li>
</ul>
<p>Cada capítulo começa com a ideia em palavras do dia a dia e depois mostra o código. Leia até onde precisar.</p>`,
  },

  words: {
    cover: 'Capa',
    contents: 'Sumário',
    part: 'Parte',
    chapter: 'Capítulo',
    figure: 'Figura',
    version: 'Versão',
    edition: (version, date) => `Versão ${version}, publicada em ${date}`,
    builtFrom: (commit, dirty) =>
      dirty
        ? `Gerado a partir do commit ${commit}, com mudanças ainda não commitadas.`
        : `Gerado a partir do commit ${commit}.`,
    animated: 'Esta figura se move no site. Assista em',
  },

  colophon: [
    'Este livro é o site de documentação do Loan Application em forma de livro. Os dois são feitos das mesmas páginas, então dizem ' +
      'a mesma coisa. O site é sempre o mais novo: {site}.',
    'O código que ele descreve, e o código-fonte deste livro, estão no GitHub: {repo}. Achou um erro? Abra uma issue lá.',
    'Algumas figuras são animações no site. O livro mostra um momento de cada uma e dá o link da página que a reproduz.',
  ],

  preface: {
    title: 'Sobre este livro',
    html: `
<p>O Loan Application é um pequeno balcão de empréstimos feito com .NET. Um pedido chega, uma verificação de crédito dá a
ele um score, e ele é aprovado, negado ou passado para uma pessoa. Cada etapa é guardada como um evento no KurrentDB, e
nada é sobrescrito. O exemplo inteiro são quatro programas pequenos, então ele cabe na sua cabeça enquanto você aprende
o que o event sourcing muda. Este livro acompanha os pedidos pelo código.</p>

<h2>Como este livro está organizado</h2>
<p>O livro vai do simples ao detalhado. Você pode parar em qualquer nível.</p>
<ol>
<li><strong>Comece aqui</strong> explica o que o exemplo faz em palavras do dia a dia. Se você for ler só quatro
capítulos, leia esses.</li>
<li><strong>Rode o exemplo</strong> coloca o balcão de empréstimos para rodar no seu computador, para você testar cada
ideia enquanto lê sobre ela. Tem exercícios que quebram o exemplo de propósito e termina com o deploy num servidor.</li>
<li><strong>Conceitos</strong> ensina uma ideia por capítulo. Cada capítulo começa pela ideia em geral e depois mostra
como o exemplo a usa.</li>
<li><strong>Os serviços</strong> e <strong>Referência</strong> descrevem o código de verdade: cada programa, evento,
endpoint e configuração.</li>
<li><strong>Quando algo dá errado</strong> mostra o que acontece quando uma parte falha e como você se recupera.</li>
<li><strong>Além deste exemplo</strong> trata do que o exemplo deixa de fora e um sistema de verdade precisa: mudar
eventos, chamar um birô de crédito, carga, prazos, monitoramento, backups, segurança e dados pessoais.</li>
<li><strong>Como contribuir</strong> mostra como rodar as verificações e acompanha a criação de um evento novo.</li>
</ol>

<h2>Como ler</h2>
<p>Palavras que talvez você não conheça têm um link na primeira vez que aparecem num capítulo, e o glossário, na parte
Referência, as reúne. Links para outros capítulos levam até eles, e as notas “Para ir mais fundo” no fim de uma seção
dão a página para onde apontam. Links para o código abrem o arquivo no GitHub.</p>
<p>O livro tem o mesmo texto do site de documentação e é organizado para ser lido do começo ao fim. Onde o site mostra uma
animação, o livro mostra um momento dela e dá o endereço da página que a reproduz.</p>
<p>O site fica em {site}.</p>
<p>O NCafe, um projeto maior do mesmo autor, tem um livro como este. Ele acrescenta filas de mensagens, vários serviços
com os próprios dados e o outbox:
<a href="https://fredimachado.github.io/NCafe/pt-BR/">fredimachado.github.io/NCafe/pt-BR</a>.</p>
`,
  },

  parts: {
    start: 
      'O que o exemplo faz, as partes que o compõem e um pedido acompanhado da entrada até a decisão. Ainda sem ' +
      'código.',
    run: 'Instale as ferramentas, suba tudo com um comando, envie um pedido e veja ele andar.',
    concepts: 
      'Event sourcing, streams, assinaturas, modelos de leitura e conflitos, cada um explicado do zero e depois ' +
      'mostrado no código.',
    services: 
      'Automated Applicants, Credit Check, Decision Engine e a aplicação web Underwriting, passo a passo, com ' +
      'links para o código.',
    operations: 
      'O que acontece quando o KurrentDB ou um worker para, o que são eventos estacionados e como recomeçar sem ' +
      'dados.',
    beyond: 
      'O que um sistema de verdade acrescenta e este exemplo deixa de fora: mudar eventos, chamar um birô de ' +
      'crédito, carga, prazos, monitoramento, backups, segurança e dados pessoais.',
    reference: 'Eventos, endpoints, configurações, portas, o mapa de pastas e um glossário com os termos deste livro.',
    contributing: 'Como rodar as verificações, e um exemplo completo que acrescenta um evento novo.',
  },
} satisfies BookLocale

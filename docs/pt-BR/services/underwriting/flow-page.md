# A página How it works

::: tip Em resumo
A página How it works mostra os eventos enquanto acontecem. Cada evento vira uma bolinha colorida que viaja até o KurrentDB
e segue para quem vai lê-lo em seguida. A página recebe as mesmas mensagens ao vivo que a página Applications, e cinco
scripts pequenos as transformam em movimento. A parte que vale estudar é a fila que mantém em ordem os eventos de cada
pedido.
:::

![A página How it works desenha os solicitantes, o KurrentDB, os dois workers, o analista e os dois desfechos, com setas entre eles e um log de eventos à direita.](/images/how-it-works.gif)

## Uma maquete do banco {#a-model-railway-of-the-bank}

Imagine uma maquete do banco sobre uma mesa, com um trenzinho para cada pasta. Quando uma folha de verdade entra numa pasta
de verdade, alguém empurra o trem correspondente até a próxima estação. Você vê onde tudo está sem ler uma única folha.

Duas regras mantêm a maquete honesta. Um trem só anda quando algo aconteceu de fato. E o trem de uma pasta passa pelas
estações na ordem certa, mesmo quando as notícias chegam com pressa.

## Cinco scripts, cinco tarefas {#five-scripts-five-jobs}

| Script | Tarefa |
|---|---|
| [`flow-page.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-page.js) | Recebe as mensagens, mantém as filas, escreve a legenda e o log, alterna entre 2D e 3D |
| [`flow-model.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-model.js) | Conhece as estações, as setas e que evento segue por qual caminho |
| [`flow-motion.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-motion.js) | Sabe quanto dura um movimento e como interrompê-lo |
| [`flow-2d.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-2d.js) | Desenha a visão plana |
| [`flow-3d.js`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/flow/flow-3d.js) | Desenha a visão 3D |

`flow-model.js` é o único script que sabe alguma coisa sobre empréstimos. Os dois que desenham conhecem estações e setas, e
nada sobre scores de crédito. Para ensinar um novo tipo de evento à página, você acrescenta um caso ao modelo, e as duas
visões conseguem reproduzi-lo.

## De uma mensagem a uma rota {#from-a-message-to-a-route}

Toda mensagem do hub contém o pedido e o evento que acabou de ser aplicado. `routeFor` transforma isso numa **rota**, que é
uma lista de trechos e uma legenda. Este é o caso de um score:

```js
case 'CreditChecked':
    return {
        hops: [['creditCheck', 'store'], ['store', 'decision']],
        caption: `Credit Check appends CreditChecked with score ${score}. ...`,
    };
```

Cada rota tem dois trechos. O primeiro é a gravação, de quem escreve até o KurrentDB. O segundo é a entrega, do KurrentDB
ao próximo leitor ou a um desfecho:

| Evento | Primeiro trecho | Segundo trecho |
|---|---|---|
| `LoanRequested` | Applicants até KurrentDB | KurrentDB até Credit Check |
| `CreditChecked` | Credit Check até KurrentDB | KurrentDB até Decision Engine |
| `ManualApprovalRequired` | Decision Engine até KurrentDB | KurrentDB até Underwriter |
| `LoanApproved`, automático | Decision Engine até KurrentDB | KurrentDB até Approved |
| `LoanApproved`, manual | Underwriter até KurrentDB | KurrentDB até Approved |
| `LoanDenied` | Os mesmos dois, conforme quem decidiu | KurrentDB até Denied |

Um tipo de evento desconhecido dá `null`, e a página o pula.

## Uma fila por pedido {#one-queue-per-application}

Os eventos podem chegar mais rápido do que uma bolinha consegue viajar. Bolinhas de pedidos diferentes podem se mover ao
mesmo tempo. Duas bolinhas do mesmo pedido não podem, ou a aprovação dele poderia ultrapassar o score. Então cada pedido
ganha a sua fila:

```js
function enqueue(message) {
    const id = message.application.id;
    const queue = queues.get(id);
    if (queue) {
        queue.push(message);
        queue.sort((a, b) => a.event.revision - b.event.revision);
        return;
    }
    const fresh = [message];
    queues.set(id, fresh);
    drain(id, fresh);
}
```

Se o pedido já tem uma fila, uma bolinha está a caminho, e a mensagem nova espera atrás dela. A lista é ordenada pela
revisão, o número do evento no stream dele. Se não há fila, uma é criada e `drain` começa a reproduzi-la. `drain` pega uma
mensagem de cada vez e espera a bolinha chegar antes de pegar a próxima. Quando a fila fica vazia, é removida.

```mermaid
flowchart TB
  Hub["ApplicationChanged"]
  Has{"Há uma fila para<br/>este pedido?"}
  Wait["Espera na fila dele,<br/>ordenada por revisão"]
  New["Fila nova"]
  Play["Reproduz um evento:<br/>dois trechos"]
  More{"Há mais esperando?"}
  Done["Remove a fila"]
  Hub --> Has
  Has -->|"sim"| Wait
  Has -->|"não"| New
  New --> Play
  Wait --> Play
  Play --> More
  More -->|"sim"| Play
  More -->|"não"| Done
```

É a mesma ideia que o event store usa: ordem estrita dentro de um pedido, nenhuma promessa entre dois pedidos.
[Streams e a ordem dos eventos](/pt-BR/concepts/streams) explica como funciona de verdade.

## Movendo uma bolinha {#moving-a-dot}

Um trecho leva 700 milissegundos, então um evento fica na tela por cerca de 1,4 segundo. Os eventos em si são mais rápidos.
Um worker só faz a pausa de dois segundos depois de gravar o evento dele, então a pausa segura o próximo pedido, e não este.
Por isso, os eventos seguintes de um pedido muitas vezes já chegaram enquanto a primeira bolinha dele ainda está em
movimento, e esperam na fila.

Quem conduz o movimento é
[`requestAnimationFrame`](https://developer.mozilla.org/docs/Web/API/Window/requestAnimationFrame), que pede ao navegador
para chamar uma função antes de desenhar o próximo quadro. A cada chamada, o script calcula a posição a partir do **tempo
que passou**, e não do número de chamadas. Os navegadores param essas chamadas numa aba escondida. Quando você volta, a
bolinha pula para onde já deveria estar, e a fila continua.

::: details Para quem prefere menos movimento
Os sistemas operacionais têm uma opção para reduzir animações, e os navegadores a informam como
[`prefers-reduced-motion`](https://developer.mozilla.org/docs/Web/CSS/@media/prefers-reduced-motion). Com ela, a bolinha não
viaja. Ela pula de estação em estação e descansa 450 milissegundos em cada uma. A visão 3D também para de girar.
:::

## Duas visões do mesmo modelo {#two-views-of-the-same-model}

As duas visões oferecem as mesmas duas funções: `play`, que anima uma rota, e `dispose`, que faz a limpeza. O
`flow-page.js` não sabe com qual delas está falando.

**A visão 2D** é um desenho [SVG](https://developer.mozilla.org/docs/Web/SVG). Uma bolinha segue a curva de uma seta, porque
o navegador consegue dizer ao script onde fica o ponto a uma certa distância ao longo da curva.

**A visão 3D** usa o [three.js](https://threejs.org/), uma biblioteca de gráficos 3D no navegador. Ela só é carregada quando
você escolhe **3D**, porque a biblioteca é grande. Cada evento gravado põe mais um disco na estação do KurrentDB, na cor do
pedido. Depois de 24 discos, o mais antigo sai, e o rótulo continua contando. Se o navegador não consegue iniciar gráficos
3D, a página avisa e mostra a visão 2D. O navegador lembra qual visão você escolheu.

::: details Trocar de visão com uma bolinha em movimento
Uma troca remove o desenho antigo no meio de um trecho. `play` então devolve `false`, que quer dizer "interrompido". O
`flow-page.js` espera a nova visão e reproduz ali o mesmo evento outra vez:

```js
while (!(await (await currentRenderer()).play(route, application, token))) {
    /* interrupted: replay */
}
```

A legenda, o log e o contador são atualizados antes desse laço, então o evento é registrado e contado uma vez, mesmo que
seja reproduzido duas.
:::

## O que a página não conta {#what-the-page-does-not-tell-you}

**Ela começa vazia.** A página mostra só o que acontece enquanto está aberta. Ela não carrega o passado, e o hub não o
envia. O número dentro do KurrentDB conta os eventos reproduzidos desde que você abriu a página. Não é o número de eventos
no event store.

**A entrega é uma suposição.** O primeiro trecho é real, já que a mensagem existe porque o evento foi guardado. O segundo
mostra para onde o evento vai quando está tudo bem. Se o Credit Check estiver parado, a bolinha viaja até ele do mesmo
jeito. A página não tem como saber, porque recebe notícias do event store, e não dos workers. O que você vai notar é que
nenhuma bolinha vem em seguida. [Quebre você mesmo](/pt-BR/run/break-it) usa exatamente isso.

**Eventos perdidos continuam perdidos.** A página Applications busca a lista de novo depois de uma reconexão. Esta não,
porque não há nada para animar numa lista. Os eventos do período sem conexão nunca aparecem aqui.

**O log é curto.** Ele guarda as 50 entradas mais novas e some quando você sai da página. O registro duradouro é o stream.

<div class="deeper">

**Para ir mais fundo:** [Acompanhe um pedido](/pt-BR/guide/follow-an-application) conta a mesma viagem em palavras.
[Serviços que reagem a eventos](/pt-BR/concepts/event-driven-services) explica por que nenhuma seta desta página liga
diretamente dois workers.

</div>

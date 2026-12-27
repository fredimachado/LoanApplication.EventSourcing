# As ideias em palavras simples

::: tip Em resumo
O exemplo usa cerca de vinte ideias que aparecem o tempo todo em sistemas maiores. Esta página explica cada uma em
poucas frases, com um caso do setor de empréstimos, e aponta para a página que vai mais fundo. Leia uma vez, de cima a
baixo. Volte aqui quando uma palavra em outra página não for familiar.
:::

## Guardando o que aconteceu {#keeping-what-happened}

**Evento.** O registro de algo que já aconteceu, com nome no passado: `LoanRequested`, `CreditChecked`, `LoanDenied`. É
uma folha com data dentro da pasta. Depois de guardado, ele nunca muda.
→ [Event sourcing](/pt-BR/concepts/event-sourcing)

**Stream.** Os eventos de um pedido, na ordem em que aconteceram. É a pasta. O pedido de Mia tem o seu próprio stream, e
os eventos de mais ninguém entram nele.
→ [Streams e a ordem dos eventos](/pt-BR/concepts/streams)

**Event sourcing.** Tratar os streams como o único registro da verdade. Nenhuma tabela diz "Mia: aprovado". Para saber
em que pé está o pedido, você lê os eventos dele do primeiro ao último. Uma conta bancária funciona do mesmo jeito: o
saldo é o que você encontra quando soma todos os depósitos e pagamentos.
→ [Event sourcing](/pt-BR/concepts/event-sourcing)

**Event store.** Um banco de dados feito para acrescentar eventos a streams e entregá-los de novo. O exemplo usa o
KurrentDB, que antes se chamava EventStoreDB.
→ [Como um evento é guardado](/pt-BR/concepts/storing-events)

## Trabalhando juntos sem chamar uns aos outros {#working-together-without-calling-each-other}

**Serviço.** Um programa que faz uma tarefa e roda sozinho. O Credit Check dá scores e não faz mais nada.
→ [A visão geral](/pt-BR/guide/big-picture)

**Reagir a eventos.** Nenhum programa diz a outro o que fazer. O Credit Check espera pedidos, o Decision Engine espera
scores, e cada um acrescenta o seu evento quando termina. Dançarinos que sabem os próprios passos não precisam de
alguém ditando a dança, por isso esse estilo se chama
[coreografia](https://en.wikipedia.org/wiki/Service_choreography).
→ [Serviços que reagem a eventos](/pt-BR/concepts/event-driven-services)

**Assinatura persistente.** Uma lista de tarefas que o KurrentDB mantém para um worker. Ele entrega um evento depois do
outro e lembra quais foram feitos, mesmo com o worker desligado.
→ [Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions)

**Confirmação.** O aviso do worker de que terminou com um evento, chamado de **ack** para encurtar. Até o KurrentDB
receber esse aviso, o evento continua na lista e pode ser entregue de novo.
→ [Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions)

**Assinatura catch-up.** Ler o arquivo a partir de um ponto que você escolhe e depois ficar ali, ouvindo os eventos
novos. Quem lê cuida do próprio lugar. A aplicação web começa do primeiro de todos os eventos cada vez que roda.
→ [Assinaturas catch-up](/pt-BR/concepts/catch-up-subscriptions)

## Transformando eventos numa página {#turning-events-into-a-page}

**Modelo de leitura.** Dados arrumados para uma tela. A lista da página Applications é um: uma linha por pedido, com o
score e o status mais recentes. Ele é calculado a partir dos eventos, então pode ser jogado fora e montado de novo.
→ [Modelos de leitura e projeções](/pt-BR/concepts/read-models)

**Projeção.** O código que transforma eventos num modelo de leitura. Ele recebe a linha atual e um evento, e devolve a
linha nova. Dê a ele um `CreditChecked` com 5, e a linha ganha um score 5.
→ [Modelos de leitura e projeções](/pt-BR/concepts/read-models)

**CQRS.** Usar um modelo para mudar os dados e outro para lê-los. O exemplo muda as coisas acrescentando eventos e lê da
lista que a projeção montou. As letras vêm de
[Command Query Responsibility Segregation](https://learn.microsoft.com/azure/architecture/patterns/cqrs), a separação de
responsabilidades entre comandos e consultas.
→ [Modelos de leitura e projeções](/pt-BR/concepts/read-models)

**Consistência eventual.** A lista está sempre um pouco atrás dos eventos, porque um evento é guardado primeiro e lido
depois. Em geral, a diferença é curta demais para notar. Ela significa que "a sua decisão está guardada" e "a página
mostra a sua decisão" são dois momentos, e não um.
→ [Consistência eventual](/pt-BR/concepts/consistency)

**Atualizações ao vivo.** O navegador mantém aberta uma conexão com a aplicação web, e a aplicação web envia cada
mudança por ela. Você nunca precisa recarregar a página. O exemplo usa
[SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction) para isso.
→ [Atualizações ao vivo](/pt-BR/concepts/real-time)

## Quando algo colide ou falha {#when-things-clash-or-fail}

**Revisão.** O número de um evento no seu stream, a partir do 0. A revisão do último evento serve de versão do pedido.
→ [Versões e conflitos](/pt-BR/concepts/concurrency)

**Revisão esperada.** Uma condição para acrescentar um evento: "guarde isto só se o último evento ainda for o número 2".
Se dois analistas decidem ao mesmo tempo, o primeiro faz o último evento passar a ser o número 3, e a condição do
segundo deixa de valer. Nada fica travado. Conferir no fim em vez de travar no começo se chama
[concorrência otimista](https://en.wikipedia.org/wiki/Optimistic_concurrency_control).
→ [Versões e conflitos](/pt-BR/concepts/concurrency)

**Entrega pelo menos uma vez (at-least-once).** O KurrentDB pode entregar o mesmo evento a um worker duas vezes, por
exemplo quando o worker parou antes de dizer "pronto". Por isso o worker precisa lidar bem com repetições. Aqui quem
faz isso é a revisão esperada: um segundo score para o mesmo pedido é recusado.
→ [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery)

**Evento estacionado (parked).** Um evento que o worker não conseguiu tratar, posto de lado para não travar os que vêm
atrás. Ele fica ali até uma pessoa olhar. É a pasta na bandeja marcada "problema".
→ [Eventos estacionados](/pt-BR/operations/parked-events)

**Regras como funções simples.** A regra da decisão manual é uma função que recebe valores e devolve um valor. Ela não lê
banco de dados nem relógio. Isso a deixa fácil de ler e rápida de testar.
→ [Regras como funções simples](/pt-BR/concepts/business-rules)

## Rodando e observando {#running-and-watching-it}

**Contêiner.** Um programa empacotado com tudo de que precisa para rodar. O KurrentDB roda num contêiner
[Docker](https://docs.docker.com/get-started/docker-overview/), então você não precisa instalá-lo.
→ [O que instalar](/pt-BR/run/prerequisites)

**Aspire.** Uma ferramenta que sobe o KurrentDB e os quatro programas com um comando, diz a cada programa onde está o
KurrentDB e oferece uma página para você observá-los.
→ [Rode com o Aspire](/pt-BR/run/aspire)

**Observabilidade.** Conseguir saber o que um programa em execução está fazendo a partir do que ele informa: as linhas de
log, os números e os **traces**, que acompanham um trabalho de um passo a outro.
→ [Observabilidade](/pt-BR/concepts/observability)

---
outline: 2
---

# Glossário

::: tip Em resumo
Os termos que este site usa, em ordem alfabética do termo em inglês. Cada um tem uma definição simples, o que significa
neste exemplo quando isso ajuda e um link para a página que vai mais fundo. Use a busca do navegador (Ctrl+F ou Cmd+F)
ou a busca do site para ir direto a uma palavra.
:::

## A {#a}

### Confirmação (Acknowledgement) {#acknowledgement}
A mensagem de um worker para o KurrentDB que diz "terminei com este evento". Até ela chegar, o evento pode ser entregue
de novo. Costuma ser abreviada como **ack**; o contrário é um [nack](#nack). Neste exemplo: o Credit Check e o Decision
Engine confirmam um evento depois de guardar o seu próprio. Veja
[Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions).

### Agregado (Aggregate) {#aggregate}
Em muitos sistemas com event sourcing, o objeto que é dono de um stream de eventos e das regras para acrescentar a ele.
Neste exemplo: não há nenhum. As regras são curtas o bastante para viver em funções simples.
[Martin Fowler: DDD Aggregate](https://martinfowler.com/bliki/DDD_Aggregate.html). Veja
[Regras como funções simples](/pt-BR/concepts/business-rules).

### Stream de todos os eventos (All stream) {#all-stream}
O log do KurrentDB com todos os eventos, de todos os streams, na ordem em que foram guardados. O nome dele é `$all`.
Neste exemplo: a aplicação web o lê e fica só com os eventos cujo stream tem o nome começando com `loanRequest-`. Veja
[Streams e a ordem dos eventos](/pt-BR/concepts/streams).

### API {#api}
Sigla de application programming interface (interface de programação de aplicações), o conjunto de requisições que um
programa responde. Neste exemplo: os quatro endpoints HTTP sob `/api/applications` na aplicação web.
[Wikipedia](https://en.wikipedia.org/wiki/API). Veja [API HTTP e hub](/pt-BR/reference/http-api).

### Acrescentar (Append) {#append}
Pôr um evento no fim de um stream. É o único jeito de escrever nele: não existe inserir no meio nem alterar. Veja
[Como um evento é guardado](/pt-BR/concepts/storing-events).

### AppHost {#apphost}
O projeto do Aspire que lista cada programa e contêiner e os sobe na sua máquina. Neste exemplo:
`src/LoanApplication.EventSourcing.AppHost`. Veja [AppHost e service defaults](/pt-BR/services/apphost).

### Solicitante (Applicant) {#applicant}
A pessoa que pede um empréstimo. Neste exemplo: sempre fictícia, uma das quatro do Automated Applicants ou uma das oito
por trás do botão **Simulate application**. Veja [Automated Applicants](/pt-BR/services/automated-applicants).

### Pedido de empréstimo (Application) {#application}
O pedido de um empréstimo e tudo o que acontece com ele. Em inglês a palavra é "application", que também quer dizer
aplicação; neste site ela é sempre o pedido, e o software é chamado de programa ou serviço. Veja
[Acompanhe um pedido](/pt-BR/guide/follow-an-application).

### Aspire {#aspire}
Um conjunto de ferramentas que sobe todas as partes de um sistema na sua máquina, conecta umas às outras e as mostra num
[painel](#dashboard). [aspire.dev](https://aspire.dev/). Veja [Rode com o Aspire](/pt-BR/run/aspire).

### Entrega pelo menos uma vez (At-least-once delivery) {#at-least-once-delivery}
A promessa de que cada evento é entregue uma ou mais vezes, nunca zero. O preço é que um worker pode receber o mesmo
evento duas vezes. Neste exemplo: as assinaturas persistentes funcionam assim, e a
[revisão esperada](#expected-revision) impede que uma repetição cause estrago. Veja
[Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery).

### AtomPub {#atompub}
Um jeito mais antigo de ler os streams do KurrentDB por HTTP, desligado por padrão. Neste exemplo: o AppHost o liga,
porque o [navegador de streams](#stream-browser) precisa dele. Veja [Olhe por dentro](/pt-BR/run/look-inside).

### Trilha de auditoria (Audit trail) {#audit-trail}
O registro de quem fez o quê e quando. Um sistema com event sourcing tem uma sem trabalho extra, porque os eventos são
os dados. [Wikipedia](https://en.wikipedia.org/wiki/Audit_trail). Veja
[Event sourcing](/pt-BR/concepts/event-sourcing).

## B {#b}

### Serviço em segundo plano (Background service) {#background-service}
Uma classe de um programa .NET que inicia junto com o programa e roda até ele parar, sem que ninguém a chame. Neste
exemplo: cada worker é um, e a parte da aplicação web que lê eventos também.
[Microsoft Learn](https://learn.microsoft.com/dotnet/core/extensions/workers). Veja
[Credit Check](/pt-BR/services/credit-check).

### Backplane {#backplane}
Um canal compartilhado pelo qual várias cópias de um servidor SignalR enviam atualizações ao vivo aos navegadores umas
das outras. Neste exemplo: nenhum, porque cada cópia da aplicação web leria todos os eventos por conta própria. Veja
[Mais carga](/pt-BR/beyond/scaling).

## C {#c}

### Assinatura catch-up (Catch-up subscription) {#catch-up-subscription}
Um jeito de ler eventos de um ponto escolhido até o mais novo e depois continuar recebendo os próximos. Quem lê cuida do
próprio lugar. Neste exemplo: a aplicação web usa uma e começa do primeiro evento todas as vezes.
[Documentação do KurrentDB](https://docs.kurrent.io/clients/dotnet/v1.4/subscriptions.html). Veja
[Assinaturas catch-up](/pt-BR/concepts/catch-up-subscriptions).

### Em dia (Caught up) {#caught-up}
O momento em que uma assinatura catch-up já leu todos os eventos guardados e segue com os novos. Neste exemplo: até lá a
API segura as respostas, para ninguém ver meia lista. Veja
[A lista por trás da página](/pt-BR/services/underwriting/read-model).

### Checkpoint {#checkpoint}
Uma posição guardada que diz até onde um leitor chegou. Neste exemplo: o KurrentDB guarda uma para o grupo de cada
worker, depois de pelo menos dez eventos tratados. A aplicação web não guarda nenhuma. Veja
[Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions).

### Coreografia (Choreography) {#choreography}
Um estilo em que cada serviço reage a eventos e ninguém comanda o todo. O contrário é a [orquestração](#orchestration).
[Microsoft Learn](https://learn.microsoft.com/azure/architecture/patterns/choreography). Veja
[Serviços que reagem a eventos](/pt-BR/concepts/event-driven-services).

### Circuit breaker {#circuit-breaker}
Código que para de chamar um serviço que não para de falhar e tenta de novo depois de um tempo. O nome vem do disjuntor
elétrico. [Microsoft Learn](https://learn.microsoft.com/azure/architecture/patterns/circuit-breaker). Veja
[Chamar um birô de crédito de verdade](/pt-BR/beyond/real-credit-checks).

### Cluster {#cluster}
Vários servidores KurrentDB com os mesmos dados, para que um possa falhar. Neste exemplo: um servidor só. Veja
[Backups e alta disponibilidade](/pt-BR/beyond/backup).

### Consumidores concorrentes (Competing consumers) {#competing-consumers}
Várias cópias de um worker que dividem uma lista de trabalho, de modo que cada evento vai para uma delas. Neste exemplo:
uma cópia de cada worker, embora os grupos permitam mais.
[Enterprise Integration Patterns](https://www.enterpriseintegrationpatterns.com/patterns/messaging/CompetingConsumers.html).
Veja [Mais carga](/pt-BR/beyond/scaling).

### Conflito (Conflict) {#conflict}
O que acontece quando dois autores agem sobre a mesma versão de alguma coisa. O segundo é recusado. Neste exemplo: a API
responde `409 Conflict` ao mais lento de dois analistas. Veja [Versões e conflitos](/pt-BR/concepts/concurrency).

### Connection string {#connection-string}
Uma linha de texto que diz a um programa onde está um banco de dados e como se conectar. Neste exemplo: o Aspire a
entrega a cada programa em `ConnectionStrings__eventstore`. Veja [Configuração](/pt-BR/reference/configuration).

### Contêiner (Container) {#container}
Um programa empacotado com tudo de que precisa, que roda separado do resto da máquina. Neste exemplo: o KurrentDB roda
em um. [Documentação do Docker](https://docs.docker.com/get-started/docker-overview/). Veja
[O que instalar](/pt-BR/run/prerequisites).

### CQRS {#cqrs}
Command Query Responsibility Segregation: um modelo para mudar os dados e outro para lê-los. Neste exemplo: as mudanças
são eventos no KurrentDB, e as leituras vêm da lista na memória da aplicação web.
[Martin Fowler](https://martinfowler.com/bliki/CQRS.html). Veja
[Modelos de leitura e projeções](/pt-BR/concepts/read-models).

### Birô de crédito (Credit bureau) {#credit-bureau}
Uma empresa que reúne informações sobre como as pessoas pagam as suas dívidas e vende scores de crédito. Neste exemplo:
não há nenhum, já que o score é sorteado. Veja
[Chamar um birô de crédito de verdade](/pt-BR/beyond/real-credit-checks).

### Score de crédito (Credit score) {#credit-score}
Um número que diz qual é a chance de uma pessoa pagar um empréstimo. Neste exemplo: um número sorteado de 1 a 9. Veja
[Credit Check](/pt-BR/services/credit-check).

### Crypto-shredding {#crypto-shredding}
Criptografar os dados de uma pessoa com uma chave só dela e apagar a chave quando os dados precisam sumir. Os eventos
guardados ficam, mas ninguém consegue ler aquela parte de novo. Neste exemplo: não é feito.
[Wikipedia](https://en.wikipedia.org/wiki/Crypto-shredding). Veja
[Dados pessoais num log de eventos](/pt-BR/beyond/personal-data).

## D {#d}

### Painel (Dashboard) {#dashboard}
A página web do Aspire com o estado, os logs, os traces e as métricas de cada programa.
[aspire.dev](https://aspire.dev/dashboard/overview/). Veja [Olhe por dentro](/pt-BR/run/look-inside).

### Dead letter {#dead-letter}
Uma mensagem posta de lado porque ninguém conseguiu tratá-la. É o nome que os message brokers usam. O KurrentDB chama a
mesma coisa de [evento estacionado](#parked-event). Veja
[Quando usar um message broker](/pt-BR/beyond/message-brokers).

### Decisão (Decision) {#decision}
A resposta a um pedido: aprovado ou negado. Ela é **automática** quando o Decision Engine decide e **manual** quando um
analista de crédito decide. Veja [Decision Engine](/pt-BR/services/decision-engine).

### Certificado de desenvolvimento (Development certificate) {#development-certificate}
Um certificado que o .NET cria para que os programas na sua própria máquina possam usar `https`. O navegador mostra um
aviso até você confiar nele. [Microsoft Learn](https://learn.microsoft.com/dotnet/core/tools/dotnet-dev-certs). Veja
[O que instalar](/pt-BR/run/prerequisites).

### Docker {#docker}
A ferramenta que roda [contêineres](#container). [docker.com](https://www.docker.com/). Veja
[O que instalar](/pt-BR/run/prerequisites).

### Assinatura interrompida (Dropped subscription) {#dropped-subscription}
Uma assinatura que terminou porque a conexão caiu ou o KurrentDB parou. Neste exemplo: a aplicação web e os dois workers
assinam de novo sozinhos. Veja [O que acontece quando uma parte falha](/pt-BR/operations/failures).

## E {#e}

### Endpoint {#endpoint}
Um endereço e um método que um programa responde, como `POST /api/applications/simulate`. Veja
[API HTTP e hub](/pt-BR/reference/http-api).

### Variável de ambiente (Environment variable) {#environment-variable}
Um valor com nome que um programa recebe de quem o inicia. Neste exemplo: o Aspire as usa para passar configurações a
cada programa. [Wikipedia](https://en.wikipedia.org/wiki/Environment_variable). Veja
[Configuração](/pt-BR/reference/configuration).

### Evento (Event) {#event}
O registro de algo que aconteceu, com nome no passado e que nunca muda. Neste exemplo: são cinco, de `LoanRequested` a
`LoanDenied`. Veja [Eventos e streams](/pt-BR/reference/events).

### Orientado a eventos (Event-driven) {#event-driven}
Feito de programas que reagem a eventos em vez de chamar uns aos outros.
[Martin Fowler](https://martinfowler.com/articles/201701-event-driven.html). Veja
[Serviços que reagem a eventos](/pt-BR/concepts/event-driven-services).

### Event sourcing {#event-sourcing}
Guardar cada evento como o único registro da verdade e calcular o estado atual a partir deles.
[Microsoft Learn](https://learn.microsoft.com/azure/architecture/patterns/event-sourcing). Veja
[Event sourcing](/pt-BR/concepts/event-sourcing).

### Event store {#event-store}
Um banco de dados feito para acrescentar eventos a streams e lê-los de volta em ordem. Neste exemplo: o
[KurrentDB](#kurrentdb). Veja [Como um evento é guardado](/pt-BR/concepts/storing-events).

### Tipo do evento (Event type) {#event-type}
O nome guardado com um evento que diz de que espécie ele é. Neste exemplo: o nome da classe C#, como `CreditChecked`.
Veja [Como um evento é guardado](/pt-BR/concepts/storing-events).

### Stream por tipo de evento (Event type stream) {#event-type-stream}
Um stream que o KurrentDB enche com links para cada evento de um tipo. O nome dele começa com `$et-`. Neste exemplo: o
Credit Check lê `$et-LoanRequested`, e o Decision Engine lê `$et-CreditChecked`. Veja
[Streams e a ordem dos eventos](/pt-BR/concepts/streams).

### Consistência eventual (Eventual consistency) {#eventual-consistency}
A situação em que uma cópia dos dados fica um pouco atrás do original e o alcança sozinha. Neste exemplo: a lista na
página segue os eventos no KurrentDB. [Wikipedia](https://en.wikipedia.org/wiki/Eventual_consistency). Veja
[Consistência eventual](/pt-BR/concepts/consistency).

### Revisão esperada (Expected revision) {#expected-revision}
Uma condição para acrescentar um evento: guarde-o só se o último evento do stream ainda tiver este número. Neste
exemplo: os workers e a decisão manual a usam. Veja [Versões e conflitos](/pt-BR/concepts/concurrency).

## F {#f}

### Fold {#fold}
Percorrer uma lista item por item mantendo um resultado parcial. Uma projeção é um fold sobre eventos: a linha até aqui
mais um evento dá a próxima linha. [Wikipedia](https://en.wikipedia.org/wiki/Fold_(higher-order_function)). Veja
[Modelos de leitura e projeções](/pt-BR/concepts/read-models).

## G {#g}

### gRPC {#grpc}
Um jeito de programas chamarem uns aos outros por HTTP/2 com mensagens compactas. Neste exemplo: o cliente do KurrentDB o
usa por baixo. [grpc.io](https://grpc.io/). Veja [Stack de tecnologia](/pt-BR/reference/tech-stack).

### GUID {#guid}
Um id longo e aleatório que, na prática, nunca se repete. Neste exemplo: cada pedido tem um, e o nome do stream dele o
contém sem os hifens. [Wikipedia](https://en.wikipedia.org/wiki/Universally_unique_identifier). Veja
[Streams e a ordem dos eventos](/pt-BR/concepts/streams).

## H {#h}

### Handler {#handler}
O método chamado para cada evento que um programa recebe. Neste exemplo: `CheckCreditScore` no Credit Check e
`DecideOnCreditScore` no Decision Engine. Veja [Credit Check](/pt-BR/services/credit-check).

### Health check {#health-check}
Uma pequena requisição que pergunta a um programa se ele está bem. Neste exemplo: `/health` também confere se o programa
alcança o KurrentDB, e `/alive` só se ele está rodando.
[Microsoft Learn](https://learn.microsoft.com/aspnet/core/host-and-deploy/health-checks). Veja
[Observabilidade](/pt-BR/concepts/observability).

### Alta disponibilidade (High availability) {#high-availability}
Ser construído de modo que o sistema continue quando uma máquina falha. Neste exemplo: não é oferecida.
[Wikipedia](https://en.wikipedia.org/wiki/High_availability). Veja
[Backups e alta disponibilidade](/pt-BR/beyond/backup).

### Código de status HTTP (HTTP status code) {#http-status-code}
O número de três dígitos numa resposta HTTP que diz como foi, como 202 ou 409.
[MDN](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status). Veja [APIs HTTP](/pt-BR/concepts/http-apis).

### Hub {#hub}
A parte de um servidor SignalR a que os navegadores se conectam. Neste exemplo: `/underwritingHub`, que só envia. Veja
[Atualizações ao vivo](/pt-BR/concepts/real-time).

## I {#i}

### Idempotência (Idempotency) {#idempotency}
A propriedade de que fazer algo duas vezes tem o mesmo efeito que fazer uma. Neste exemplo: um evento repetido não
consegue acrescentar um segundo score nem uma segunda decisão, porque a revisão esperada não serve mais.
[Wikipedia](https://en.wikipedia.org/wiki/Idempotence). Veja
[Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery).

### Chave de idempotência (Idempotency key) {#idempotency-key}
Um id que você envia com uma requisição para que o outro lado reconheça uma repetição. Neste exemplo: nenhuma, já que
nenhum serviço de fora é chamado. [Documentação da Stripe](https://docs.stripe.com/api/idempotent_requests). Veja
[Chamar um birô de crédito de verdade](/pt-BR/beyond/real-credit-checks).

### Mensagem de integração (Integration message) {#integration-message}
Uma mensagem escrita para outros sistemas lerem, separada dos eventos do próprio sistema, para que cada um possa mudar
sem o outro. Neste exemplo: nenhuma, porque os serviços compartilham os eventos guardados. Veja
[Quando usar um message broker](/pt-BR/beyond/message-brokers).

## J {#j}

### JSON {#json}
Um formato de texto para dados, feito de nomes e valores. Neste exemplo: tanto os eventos guardados quanto a API o usam.
[json.org](https://www.json.org/). Veja [Como um evento é guardado](/pt-BR/concepts/storing-events).

## K {#k}

### Kedgr {#kedgr}
Uma ferramenta que faz o deploy de programas nos seus próprios servidores Linux a partir de uma descrição guardada no
repositório. [kedgr.com](https://kedgr.com/). Veja [Faça o deploy num servidor](/pt-BR/run/kedgr).

### KurrentDB {#kurrentdb}
O event store que este exemplo usa. Antes ele se chamava EventStoreDB, e é por isso que alguns nomes ainda dizem
`eventstore`. [kurrent.io](https://www.kurrent.io/). Veja [Stack de tecnologia](/pt-BR/reference/tech-stack).

## L {#l}

### Atraso (Lag) {#lag}
A distância entre um leitor e o evento mais novo. Neste exemplo: em geral muito curta, e maior quando vários pedidos
esperam por um worker que faz uma pausa de dois segundos depois de cada um. Veja
[O que vigiar em produção](/pt-BR/beyond/monitoring).

### Perfil de execução (Launch profile) {#launch-profile}
Um conjunto com nome de configurações de início de um programa .NET, como os endereços dele. Eles ficam em
`Properties/launchSettings.json`. [Microsoft Learn](https://learn.microsoft.com/aspnet/core/fundamentals/environments).
Veja [Portas e URLs](/pt-BR/reference/ports).

### Evento de link (Link event) {#link-event}
Um evento pequeno que só aponta para outro. Neste exemplo: os streams `$et-` são feitos deles, e `resolveLinkTos: true`
diz ao KurrentDB para entregar o evento por trás do link. Veja
[Streams e a ordem dos eventos](/pt-BR/concepts/streams).

### Atualizações ao vivo (Live updates) {#live-updates}
Mudanças que o servidor envia a uma página aberta sem que ela peça. Neste exemplo: o [SignalR](#signalr) as leva. Veja
[Atualizações ao vivo](/pt-BR/concepts/real-time).

### Log {#log}
Linhas de texto que um programa escreve sobre o que está fazendo. Um log **estruturado** também guarda os valores como
campos separados, para você poder buscar neles. A palavra também serve para uma lista que só cresce, como em "log de
eventos". Veja [Observabilidade](/pt-BR/concepts/observability).

## M {#m}

### Message broker {#message-broker}
Um programa que recebe mensagens de um serviço e as entrega a outros, como o [RabbitMQ](https://www.rabbitmq.com/).
Neste exemplo: nenhum, já que o KurrentDB repassa os eventos. Veja
[Quando usar um message broker](/pt-BR/beyond/message-brokers).

### Metadados (Metadata) {#metadata}
Dados sobre um evento, guardados ao lado dele. Neste exemplo: o nome do tipo .NET e os ids que conectam um trace. Veja
[Como um evento é guardado](/pt-BR/concepts/storing-events).

### Métrica (Metric) {#metric}
Um número medido ao longo do tempo, como requisições por segundo ou memória em uso.
[OpenTelemetry](https://opentelemetry.io/docs/concepts/signals/metrics/). Veja
[Observabilidade](/pt-BR/concepts/observability).

### Minimal API {#minimal-api}
O jeito curto de definir endpoints HTTP no ASP.NET Core, com chamadas como `MapGet` e `MapPost`. Neste exemplo:
`ApplicationEndpoints.cs`. [Microsoft Learn](https://learn.microsoft.com/aspnet/core/fundamentals/minimal-apis). Veja
[APIs HTTP](/pt-BR/concepts/http-apis).

## N {#n}

### Nack {#nack}
Abreviação de negative acknowledgement (confirmação negativa): o aviso de um worker de que não tratou um evento. Ele
também diz o que fazer com o evento. Neste exemplo: sempre "estacionar". Veja
[Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions).

## O {#o}

### Observabilidade (Observability) {#observability}
Conseguir saber o que um sistema em execução está fazendo a partir do que ele informa: logs, métricas e traces.
[OpenTelemetry](https://opentelemetry.io/docs/concepts/observability-primer/). Veja
[Observabilidade](/pt-BR/concepts/observability).

### OpenTelemetry {#opentelemetry}
Um padrão aberto, com bibliotecas, para enviar logs, métricas e traces. Neste exemplo: cada programa o configura pelos
[service defaults](#service-defaults). [opentelemetry.io](https://opentelemetry.io/). Veja
[Observabilidade](/pt-BR/concepts/observability).

### Concorrência otimista (Optimistic concurrency) {#optimistic-concurrency}
Deixar todo mundo trabalhar sem travas e conferir, na hora de escrever, se nada mudou. Neste exemplo: a
[revisão esperada](#expected-revision) é essa conferência.
[Wikipedia](https://en.wikipedia.org/wiki/Optimistic_concurrency_control). Veja
[Versões e conflitos](/pt-BR/concepts/concurrency).

### Orquestração (Orchestration) {#orchestration}
Um estilo em que um programa comanda os outros e conhece todos os passos. O contrário é a [coreografia](#choreography).
Neste exemplo: não é usada. Veja [Serviços que reagem a eventos](/pt-BR/concepts/event-driven-services).

### Outbox {#outbox}
Uma lista de mensagens a enviar, guardada junto com a mudança que elas descrevem, para que uma não exista sem a outra.
Neste exemplo: não é necessária, já que nenhuma mensagem sai do KurrentDB.
[microservices.io](https://microservices.io/patterns/data/transactional-outbox.html). Veja
[Quando usar um message broker](/pt-BR/beyond/message-brokers).

## P {#p}

### Evento estacionado (Parked event) {#parked-event}
Um evento que um worker não conseguiu tratar e que o KurrentDB pôs de lado. O pedido por trás dele para de andar até
alguém olhar. Veja [Eventos estacionados](/pt-BR/operations/parked-events).

### Tempo de vida persistente (Persistent lifetime) {#persistent-lifetime}
Uma configuração do Aspire que mantém um contêiner rodando depois que o AppHost para. Ela não preserva os dados quando o
contêiner é substituído. Neste exemplo: o KurrentDB a tem.
[aspire.dev](https://aspire.dev/app-host/resource-lifetimes/). Veja [Rode com o Aspire](/pt-BR/run/aspire).

### Assinatura persistente (Persistent subscription) {#persistent-subscription}
Uma lista de trabalho que o KurrentDB mantém para um grupo de workers. O servidor lembra o que já foi feito. Neste
exemplo: o Credit Check e o Decision Engine têm uma cada.
[Documentação do KurrentDB](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html). Veja
[Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions).

### Posição (Position) {#position}
O lugar de um evento no [stream de todos os eventos](#all-stream). O lugar dele no próprio stream é a
[revisão](#revision). Neste exemplo: a aplicação web guarda em memória a última posição, para seguir dali quando a
assinatura cai. Veja [Streams e a ordem dos eventos](/pt-BR/concepts/streams).

### Projeção (Projection) {#projection}
Código que transforma eventos em outra coisa, em geral um modelo de leitura. Neste exemplo: `LoanApplicationProjection`,
na aplicação web. O KurrentDB tem as dele, chamadas de [projeções de sistema](#system-projection). Veja
[Modelos de leitura e projeções](/pt-BR/concepts/read-models).

### Função pura (Pure function) {#pure-function}
Uma função cujo resultado depende só do que você passa a ela e que não muda mais nada. Neste exemplo:
`ManualDecision.Decide` e a projeção. [Wikipedia](https://en.wikipedia.org/wiki/Pure_function). Veja
[Regras como funções simples](/pt-BR/concepts/business-rules).

## R {#r}

### Condição de corrida (Race condition) {#race-condition}
Uma situação em que o resultado depende de qual de duas coisas acontece primeiro. Neste exemplo: dois analistas decidindo
ao mesmo tempo. [Wikipedia](https://en.wikipedia.org/wiki/Race_condition). Veja
[Versões e conflitos](/pt-BR/concepts/concurrency).

### Modelo de leitura (Read model) {#read-model}
Dados arrumados para leitura, calculados a partir dos eventos. Neste exemplo: a lista de pedidos na memória da aplicação
web. Veja [Modelos de leitura e projeções](/pt-BR/concepts/read-models).

### Record {#record}
Um tipo do C# para dados, comparado pelos valores e que em geral não muda depois de criado. Neste exemplo: cada evento é
um. [Microsoft Learn](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/record). Veja
[Eventos e streams](/pt-BR/reference/events).

### Pedido encaminhado para análise manual (Referral) {#referral}
Um pedido que precisa da decisão de uma pessoa. Neste exemplo: um score 5 ou 6 leva a `ManualApprovalRequired`, e a
página diz **Needs review**. Veja [Decisões manuais](/pt-BR/services/underwriting/manual-decision).

### Reler e reenviar (Replay) {#replay}
Ler eventos antigos de novo. A aplicação web relê tudo a cada início para montar a lista. No caso de um
[evento estacionado](#parked-event), replay é entregá-lo ao worker mais uma vez. Veja
[Assinaturas catch-up](/pt-BR/concepts/catch-up-subscriptions) e
[Eventos estacionados](/pt-BR/operations/parked-events).

### Resource {#resource}
A palavra do Aspire para cada coisa que ele roda, um programa ou um contêiner. Neste exemplo: são cinco. Veja
[Rode com o Aspire](/pt-BR/run/aspire).

### Tipo de resultado (Result type) {#result-type}
Um valor de retorno que diz qual de vários desfechos aconteceu, em vez de lançar uma exceção para alguns deles. Neste
exemplo: `ManualDecisionResult`. Veja [Regras como funções simples](/pt-BR/concepts/business-rules).

### Nova tentativa (Retry) {#retry}
Tentar de novo depois de uma falha. Neste exemplo: uma assinatura que caiu é tentada de novo a cada dois segundos. Um
evento que falha não é tentado de novo. O worker o estaciona no primeiro erro. [Microsoft Learn](https://learn.microsoft.com/azure/architecture/patterns/retry).
Veja [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery).

### Revisão (Revision) {#revision}
O número de um evento no seu stream, a partir do 0. A revisão do último evento serve de versão do pedido. Veja
[Versões e conflitos](/pt-BR/concepts/concurrency).

## S {#s}

### SDK {#sdk}
Sigla de software development kit (kit de desenvolvimento de software). O SDK do .NET compila e roda o exemplo.
[Microsoft Learn](https://learn.microsoft.com/dotnet/core/sdk). Veja [O que instalar](/pt-BR/run/prerequisites).

### Serialização (Serialization) {#serialization}
Transformar um objeto em texto ou bytes para poder guardá-lo ou enviá-lo. O caminho de volta é a desserialização. Neste
exemplo: `EventStoreExtensions.cs` faz os dois. [Wikipedia](https://en.wikipedia.org/wiki/Serialization). Veja
[Como um evento é guardado](/pt-BR/concepts/storing-events).

### Serviço (Service) {#service}
Um programa que faz uma tarefa e roda sozinho. Neste exemplo: Automated Applicants, Credit Check, Decision Engine e
Underwriting. Veja [A visão geral](/pt-BR/guide/big-picture).

### Service defaults {#service-defaults}
Um pequeno projeto compartilhado que dá a cada programa os mesmos logs, traces, métricas e health checks. Veja
[AppHost e service defaults](/pt-BR/services/apphost).

### SignalR {#signalr}
A biblioteca do ASP.NET Core que permite a um servidor enviar mensagens a páginas abertas no navegador.
[Microsoft Learn](https://learn.microsoft.com/aspnet/core/signalr/introduction). Veja
[Atualizações ao vivo](/pt-BR/concepts/real-time).

### Snapshot {#snapshot}
O estado guardado depois de um evento conhecido, para que uma leitura posterior só precise dos eventos que vêm depois
dele. Neste exemplo: nenhum, porque um stream tem no máximo quatro eventos. Veja
[Mais carga](/pt-BR/beyond/scaling).

### Span {#span}
Um passo cronometrado dentro de um [trace](#trace).
[OpenTelemetry](https://opentelemetry.io/docs/concepts/signals/traces/#spans). Veja
[Olhe por dentro](/pt-BR/run/look-inside).

### Stream {#stream}
Uma lista ordenada de eventos sobre uma coisa. Neste exemplo: um por pedido, com o nome `loanRequest-` mais o id dele.
[Documentação do KurrentDB](https://docs.kurrent.io/server/v26.1/features/streams.html). Veja
[Streams e a ordem dos eventos](/pt-BR/concepts/streams).

### Navegador de streams (Stream browser) {#stream-browser}
A aba das páginas web do KurrentDB em que você abre um stream e lê os eventos dele. Veja
[Olhe por dentro](/pt-BR/run/look-inside).

### Grupo de assinatura (Subscription group) {#subscription-group}
O nome sob o qual o KurrentDB lembra até onde um worker chegou. Neste exemplo: `credit-check` e `decision-engine`. Veja
[Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions).

### Projeção de sistema (System projection) {#system-projection}
Uma projeção que já vem no KurrentDB. Neste exemplo: `$by_event_type`, que enche os streams `$et-`.
[Documentação do KurrentDB](https://docs.kurrent.io/server/v26.1/features/projections/system.html). Veja
[Streams e a ordem dos eventos](/pt-BR/concepts/streams).

## T {#t}

### Tempo limite (Timeout) {#timeout}
O tempo máximo que um programa espera por algo antes de desistir. Neste exemplo: a API espera até 10 segundos para a
lista ficar completa. Veja [APIs HTTP](/pt-BR/concepts/http-apis).

### TLS {#tls}
A criptografia por trás do `https`. Neste exemplo: a aplicação web a usa na sua máquina, e a conexão com o KurrentDB não.
[MDN](https://developer.mozilla.org/docs/Web/Security/Transport_Layer_Security). Veja
[Segurança num sistema de verdade](/pt-BR/beyond/security).

### Trace {#trace}
O registro de um trabalho ao longo dos programas que participaram dele. Neste exemplo: um pedido é vários traces.
[OpenTelemetry](https://opentelemetry.io/docs/concepts/signals/traces/). Veja
[Observabilidade](/pt-BR/concepts/observability).

## U {#u}

### Analista de crédito (Underwriter) {#underwriter}
A pessoa que, num banco, pesa o risco de um empréstimo e decide. Neste exemplo: você, com qualquer nome que digitar. Veja
[Decisões manuais](/pt-BR/services/underwriting/manual-decision).

### Upcasting {#upcasting}
Transformar um evento antigo no formato atual enquanto ele é lido. O evento guardado fica como estava. Neste exemplo: não
é feito. [Versioning in an Event Sourced System](https://leanpub.com/esversioning). Veja
[Mudar eventos](/pt-BR/beyond/changing-events).

## V {#v}

### Volume {#volume}
Um armazenamento que sobrevive ao contêiner. Neste exemplo: o AppHost não define nenhum para o KurrentDB, então os
pedidos somem quando o contêiner é substituído.
[Documentação do Docker](https://docs.docker.com/engine/storage/volumes/). Veja
[Apague os dados](/pt-BR/operations/reset).

## W {#w}

### WebSocket {#websocket}
Uma conexão entre um navegador e um servidor que fica aberta, para que os dois possam enviar a qualquer momento. O
SignalR usa uma quando pode. [MDN](https://developer.mozilla.org/docs/Web/API/WebSockets_API). Veja
[Atualizações ao vivo](/pt-BR/concepts/real-time).

### Worker {#worker}
Um programa que trabalha em segundo plano e não tem tela. Neste exemplo: o Credit Check e o Decision Engine.
[Microsoft Learn](https://learn.microsoft.com/dotnet/core/extensions/workers). Veja
[Credit Check](/pt-BR/services/credit-check).

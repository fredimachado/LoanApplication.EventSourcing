# Mapa do projeto

::: tip Em resumo
Todas as pastas do repositório e o que cada uma contém. O código está em `src`, uma pasta por projeto, e os testes estão em
`tests`. Se você quer mudar algo e não sabe onde fica, comece pela tabela no fim.
:::

## Como o repositório está organizado {#how-the-repository-is-laid-out}

O código é dividido em [projetos](https://learn.microsoft.com/dotnet/core/project-sdk/overview) .NET. Um projeto é uma pasta
com um arquivo `.csproj`, e compilá-lo gera um programa ou uma biblioteca. O arquivo de solução
[`LoanApplication.EventSourcing.slnx`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/LoanApplication.EventSourcing.slnx) lista os projetos, para que `dotnet build` e
`dotnet test` na pasta raiz encontrem todos.

Isto mostra quem usa quem. Cada seta é uma referência de um projeto a outro:

```mermaid
flowchart TB
  Host["AppHost"]
  AA["AutomatedApplicants"]
  CC["CreditCheck"]
  DE["DecisionEngine"]
  Web["Underwriting.WebApp"]
  Tests["Underwriting.WebApp.Tests"]
  Shared["Shared"]
  SD["ServiceDefaults"]
  Host --> AA
  Host --> CC
  Host --> DE
  Host --> Web
  Tests --> Web
  AA --> Shared
  CC --> Shared
  DE --> Shared
  Web --> Shared
  AA --> SD
  CC --> SD
  DE --> SD
  Web --> SD
```

Nenhum dos quatro programas se refere a outro. Eles compartilham as classes de eventos em `Shared` e só se encontram no
KurrentDB. [Serviços que reagem a eventos](/pt-BR/concepts/event-driven-services) explica por que essa é a ideia central.

## A pasta raiz {#the-root-folder}

| Arquivo ou pasta | O que é |
|---|---|
| [`src`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src) | O código |
| [`tests`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/tests) | Os testes |
| `docs` | Este site e o livro |
| `.github/workflows` | Dois workflows do [GitHub Actions](https://docs.github.com/actions), um publica o site e o outro, o livro |
| [`LoanApplication.EventSourcing.slnx`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/LoanApplication.EventSourcing.slnx) | A solução, uma lista dos projetos |
| [`aspire.config.json`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/aspire.config.json) | Diz à ferramenta de linha de comando do Aspire onde está o AppHost |
| [`.kedgr`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/.kedgr) | Os manifestos de deploy, que descrevem como o exemplo roda num servidor. [Faça o deploy num servidor](/pt-BR/run/kedgr) trata deles. |
| [`.dockerignore`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.dockerignore) | Deixa tudo, menos `src`, fora dos builds de contêiner |
| [`README.md`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/README.md) | A página de entrada no GitHub |

## Os projetos em src {#the-projects-in-src}

Todos os nomes começam com `LoanApplication.EventSourcing.`, omitido aqui:

| Pasta | O que é | Página |
|---|---|---|
| [`Shared`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared) | Os eventos, o código que os transforma em JSON e de volta, e o laço que os dois workers rodam | [Como um evento é guardado](/pt-BR/concepts/storing-events) |
| [`AutomatedApplicants`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.AutomatedApplicants) | O job que envia quatro pedidos | [Automated Applicants](/pt-BR/services/automated-applicants) |
| [`CreditCheck`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.CreditCheck) | O worker que dá o score | [Credit Check](/pt-BR/services/credit-check) |
| [`DecisionEngine`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.DecisionEngine) | O worker que decide | [Decision Engine](/pt-BR/services/decision-engine) |
| [`Underwriting.WebApp`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp) | A aplicação web | [Aplicação web Underwriting](/pt-BR/services/underwriting/) |
| [`AppHost`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.AppHost) | Inicia tudo na sua máquina | [AppHost e service defaults](/pt-BR/services/apphost) |
| [`ServiceDefaults`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.ServiceDefaults) | Logs, métricas, traces e health checks para todos os programas | [AppHost e service defaults](/pt-BR/services/apphost) |

A pasta de cada programa tem os mesmos poucos arquivos: `Program.cs`, que o inicia, os arquivos `appsettings`, um
`Dockerfile` e `Properties/launchSettings.json`. Cada worker tem mais um arquivo, com o trabalho em si. O job tem
dois: `AutomatedLoanRequests.cs` faz o trabalho, e `LoanRequest.cs` é o formato de uma entrada da lista dele.

### Shared {#shared}

| Arquivo | O que contém |
|---|---|
| [`Events/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared/Events) | Um arquivo por evento, mais `IEvent.cs` e `DecisionType.cs` |
| [`EventStoreExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs) | `Serialize` e `Deserialize` |
| [`PersistentSubscriptionExtensions.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs) | `ConsumeAsync`, o laço em que os dois workers recebem os eventos, os confirmam ou estacionam, e se conectam de novo |

### Underwriting.WebApp {#underwriting-webapp}

| Arquivo ou pasta | O que contém |
|---|---|
| [`UnderwritingService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs) | Lê todos os eventos e mantém a lista em dia |
| [`UnderwritingHub.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingHub.cs) | O hub SignalR |
| [`Applications/ApplicationEndpoints.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs) | A API HTTP |
| [`Applications/LoanApplicationProjection.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationProjection.cs) | O que cada evento faz com a entrada de um pedido |
| [`Applications/LoanApplicationStore.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationStore.cs) | A lista na memória |
| [`Applications/LoanApplicationView.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationView.cs) | O formato de uma entrada, e os status |
| [`Applications/ManualDecision.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ManualDecision.cs) | As regras para a decisão de um analista |
| [`Applications/SampleApplicants.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/SampleApplicants.cs) | As oito pessoas por trás de **Simulate application** |
| [`Pages/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Pages) | O HTML das páginas e a moldura comum a elas |
| [`wwwroot/js/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js) | Os scripts: `hub.js`, `applications.js` e a pasta `flow` |
| [`wwwroot/css/site.css`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/css/site.css) | A folha de estilo |
| [`wwwroot/lib/three/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/lib/three), [`wwwroot/js/signalr/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot/js/signalr) | Cópias de duas bibliotecas de outras pessoas |
| [`libman.json`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/libman.json) | Diz de onde vêm essas cópias |

### Duas pastas que você pode ignorar {#two-folders-you-can-ignore}

[`CommunityToolkit.Aspire.EventStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/CommunityToolkit.Aspire.EventStore) e
[`CommunityToolkit.Aspire.Hosting.EventStore`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/CommunityToolkit.Aspire.Hosting.EventStore) não estão na solução, e
nada as usa. São cópias iniciais de um código que hoje o exemplo recebe em pacotes.
[AppHost e service defaults](/pt-BR/services/apphost) conta a história delas.

## Os testes {#the-tests}

Há um projeto de testes,
[`LoanApplication.EventSourcing.Underwriting.WebApp.Tests`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests), com quatro arquivos:

| Arquivo | O que verifica |
|---|---|
| [`LoanApplicationProjectionTests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/LoanApplicationProjectionTests.cs) | O que os eventos fazem com a entrada de um pedido |
| [`LoanApplicationStoreTests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/LoanApplicationStoreTests.cs) | A lista na memória |
| [`ManualDecisionTests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/ManualDecisionTests.cs) | As regras para a decisão de uma pessoa |
| [`EventStoreExtensionsTests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/EventStoreExtensionsTests.cs) | A transformação de um evento em JSON e de volta |

Nada testa os dois workers, a API HTTP nem os scripts.
[Rode as verificações](/pt-BR/contributing/checks) mostra como rodar os testes e fala mais sobre essas lacunas.

## A documentação {#the-documentation}

| Pasta em `docs` | O que contém |
|---|---|
| `guide`, `run`, `concepts` e assim por diante | As páginas em inglês, uma pasta por parte |
| `pt-BR` | As mesmas páginas em português do Brasil |
| `images` | Imagens para os dois idiomas |
| `public`, `scripts` | O logotipo e outros arquivos que o site serve como estão, e um script que copia `images` para lá |
| `.vitepress` | As configurações e a aparência do site |
| `book` | O programa que transforma as páginas num PDF |

## Onde procurar {#where-to-look}

| Você quer mudar | Vá para |
|---|---|
| O score a partir do qual um empréstimo é aprovado | `DecisionEngineService.cs` em `DecisionEngine` |
| Como um score é obtido | `CreditCheckService.cs` em `CreditCheck` |
| O que um evento contém | `Events` em `Shared`, depois de ler [Mudar eventos](/pt-BR/beyond/changing-events) |
| O que um analista precisa preencher | `ManualDecision.cs` em `Underwriting.WebApp` |
| Uma coluna da tabela na página | `Index.cshtml` e `applications.js` em `Underwriting.WebApp` |
| O que a página animada mostra para um evento | `flow-model.js` em `Underwriting.WebApp` |
| Os solicitantes do início | `AutomatedLoanRequests.cs` em `AutomatedApplicants` |
| A porta do KurrentDB | `Program.cs` em `AppHost` |

[Acrescente um evento novo](/pt-BR/contributing/add-an-event) percorre uma mudança que passa por vários destes lugares.

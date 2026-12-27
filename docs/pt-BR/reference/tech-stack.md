# Stack de tecnologia

::: tip Em resumo
Todas as bibliotecas e ferramentas que o exemplo usa, com a versão, o que são e o que fazem aqui. As versões são as que estão
nos arquivos de projeto. Uma lista curta no fim cita ferramentas comuns que você não vai encontrar.
:::

## Onde as versões são definidas {#where-versions-are-pinned}

Os pacotes .NET têm a versão no arquivo `.csproj` de cada projeto. Não há uma lista central, mas dois projetos da solução nunca
pedem versões diferentes do mesmo pacote. As bibliotecas do navegador estão copiadas no repositório, então a versão delas é a do
arquivo copiado. As versões das ferramentas da documentação estão em `docs/package.json`.

O repositório não tem um `global.json`, o arquivo que fixaria a versão do SDK do .NET. Qualquer SDK do .NET 11 serve.

## A plataforma {#the-platform}

| Ferramenta | Versão | O que é | O que o exemplo faz com ela |
|---|---|---|---|
| [.NET](https://learn.microsoft.com/dotnet/core/introduction) | 11 (`net11.0`) | A plataforma da Microsoft para rodar programas | Roda os quatro programas e o AppHost |
| [C#](https://learn.microsoft.com/dotnet/csharp/) | O padrão do SDK | A linguagem de programação | Todo o código fora do navegador |
| [ASP.NET Core](https://learn.microsoft.com/aspnet/core/) | 11 | O framework web do .NET | A aplicação web e os endereços de saúde dos workers |
| [SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction), lado do servidor | Parte do ASP.NET Core | Mensagens do servidor para o navegador | Envia cada mudança às páginas abertas |
| [Razor Pages](https://learn.microsoft.com/aspnet/core/razor-pages/) | Parte do ASP.NET Core | Páginas HTML feitas no servidor | As molduras das duas páginas |
| [System.Text.Json](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/overview) | Parte do .NET | Transforma objetos em JSON e de volta | Os eventos, a API e o hub |

## O event store {#the-event-store}

| Ferramenta | Versão | O que é | O que o exemplo faz com ela |
|---|---|---|---|
| [KurrentDB](https://docs.kurrent.io/server/v26.1/) | 26.1.1 | Um banco de dados para eventos, antes chamado EventStoreDB | Guarda cada evento e o entrega aos serviços |
| `CommunityToolkit.Aspire.KurrentDB` | 17.0.0 | Conecta um programa ao KurrentDB | Em `Shared` e, por meio dele, nos quatro programas |
| `KurrentDB.Client` | 1.6.1 | O cliente .NET do KurrentDB | Acrescenta eventos, lê e assina |

Na sua máquina, é o pacote do AppHost que escolhe a versão do KurrentDB. O AppHost não indica nenhuma. Do mesmo modo, o
`KurrentDB.Client` vem junto com o pacote acima dele. Por isso, versões novas dos dois pacotes podem mudar ambos. Para um
servidor, os próprios [manifestos de deploy](/pt-BR/run/kedgr) indicam a versão do KurrentDB.

Os dois pacotes `CommunityToolkit` fazem parte do
[Aspire Community Toolkit](https://github.com/CommunityToolkit/Aspire), uma coleção de complementos feita pela comunidade.

## Para rodar na sua máquina {#running-it-on-your-machine}

| Ferramenta | Versão | O que é | O que o exemplo faz com ela |
|---|---|---|---|
| [Aspire](https://aspire.dev/) | 17.0.0 | Roda vários programas e contêineres juntos | Inicia o KurrentDB e os programas, mostra o painel |
| `Aspire.Hosting.AppHost` | 17.0.0 | O núcleo de um AppHost | O projeto AppHost |
| `Aspire.Hosting.Dotnet` | 17.0.0 | Permite ao AppHost iniciar projetos .NET | `AddDotnetProject` |
| `CommunityToolkit.Aspire.Hosting.KurrentDB` | 17.0.0 | Permite ao AppHost iniciar o KurrentDB | `AddKurrentDB` |
| `YamlDotNet` | 18.1.2 | Lê e escreve arquivos YAML. O Aspire precisa dele. | Está no AppHost só para substituir a versão que o Aspire traz, que tem uma [vulnerabilidade conhecida](https://github.com/advisories/GHSA-r5w3-c3gf-w53h) |
| [Docker](https://docs.docker.com/get-started/docker-overview/) | Não fixada | Roda contêineres | O KurrentDB roda num deles |

[O que instalar](/pt-BR/run/prerequisites) diz do que você precisa antes do primeiro início.

## Em todos os programas {#in-every-program}

Estes são pacotes do [`ServiceDefaults`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.ServiceDefaults/LoanApplication.EventSourcing.ServiceDefaults.csproj) e dos workers:

| Pacote | Versão | O que é | O que o exemplo faz com ele |
|---|---|---|---|
| `Microsoft.Extensions.Hosting` | 11.0.0 | Configurações, logs e serviços em segundo plano | No job e nos dois workers |
| `OpenTelemetry.Extensions.Hosting` | 1.21.0 | Coleta [telemetria](/pt-BR/concepts/observability) | A liga no início |
| `OpenTelemetry.Exporter.OpenTelemetryProtocol` | 1.21.0 | Envia a telemetria para fora | A envia ao painel |
| `OpenTelemetry.Instrumentation.AspNetCore` | 1.21.0 | Mede as requisições que chegam | Traces e métricas da aplicação web |
| `OpenTelemetry.Instrumentation.Http` | 1.21.0 | Mede as chamadas HTTP de saída | Pouco, já que nenhum programa chama outro |
| `OpenTelemetry.Instrumentation.Runtime` | 1.21.0 | Mede o próprio .NET | Memória e threads de cada programa |
| `Microsoft.Extensions.Http.Resilience` | 11.0.1 | Tempo limite e novas tentativas nas chamadas HTTP | Ligado, não usado |
| `Microsoft.Extensions.ServiceDiscovery` | 11.0.1 | Encontra programas pelo nome | Ligado, não usado |

Os dois últimos vêm do modelo de projetos do Aspire. [AppHost e service defaults](/pt-BR/services/apphost) explica por que
eles não têm o que fazer aqui.

## No navegador {#in-the-browser}

| Biblioteca | Versão | O que é | O que o exemplo faz com ela |
|---|---|---|---|
| [Cliente SignalR](https://learn.microsoft.com/aspnet/core/signalr/javascript-client) | 8.0.7 | O lado do navegador no SignalR | Recebe as mensagens ao vivo |
| [three.js](https://threejs.org/) | 0.187.0 | Gráficos 3D no navegador | A visão 3D de **How it works** |

Todo o resto no navegador é JavaScript, HTML e CSS puros. Não há framework nem etapa de build.

O [LibMan](https://learn.microsoft.com/aspnet/core/client-side/libman/), uma pequena ferramenta da Microsoft, buscou as duas
cópias. O arquivo dele, [`libman.json`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/libman.json), diz a versão exata de cada uma, `@microsoft/signalr@8.0.7` e
`three@0.187.0`. Se você restaurar os arquivos com o LibMan, recebe de novo as mesmas versões.

## Testes {#tests}

| Pacote | Versão | O que é | O que o exemplo faz com ele |
|---|---|---|---|
| [`xunit`](https://xunit.net/) | 2.9.3 | Um framework de testes | Todos os testes |
| `xunit.runner.visualstudio` | 3.1.5 | Conecta o xUnit ao `dotnet test` e ao Visual Studio | Encontra e roda os testes |
| `Microsoft.NET.Test.Sdk` | 17.14.1 | Faz de um projeto um projeto de testes | Necessário para o `dotnet test` |
| `coverlet.collector` | 6.0.4 | Mede quanto do código os testes alcançam | Disponível, usado só quando pedido |

## Imagens de contêiner {#container-images}

| Imagem | Versão | O que é | O que o exemplo faz com ela |
|---|---|---|---|
| `mcr.microsoft.com/dotnet/sdk` | 11.0 | O .NET com as ferramentas de build | Compila cada programa |
| `mcr.microsoft.com/dotnet/aspnet` | 11.0 | O .NET para rodar programas web | Roda cada programa, inclusive o job |
| `docker.kurrent.io/kurrent-latest/kurrentdb` | 26.1.1 | KurrentDB | O banco de dados, na sua máquina e num servidor |

Os Dockerfiles usam as duas primeiras. Eles só importam quando você
[faz o deploy do exemplo num servidor](/pt-BR/run/kedgr), onde uma ferramenta chamada [Kedgr](https://kedgr.com/) roda as
imagens. `11.0` quer dizer a 11.0 mais nova no momento do build.

## Este site e o livro {#this-site-and-the-book}

| Ferramenta | Versão | O que é | O que faz aqui |
|---|---|---|---|
| [Node.js](https://nodejs.org/) | 24 no GitHub | Roda JavaScript fora do navegador | Gera o site e o livro |
| [VitePress](https://vitepress.dev/) | 1.6.4 | Transforma Markdown num site | Este site |
| [Mermaid](https://mermaid.js.org/) | 11.17.2 | Desenha diagramas a partir de texto | Todos os diagramas |
| `vitepress-plugin-mermaid` | 2.0.17 | Conecta os dois | Os diagramas no site |
| [Paged.js](https://pagedjs.org/) | 0.4.3 | Diagrama páginas web como páginas de livro | O livro |
| [Playwright](https://playwright.dev/) | 1.65.2 | Controla um navegador a partir de um programa | Imprime o livro em PDF |
| `pdf-lib` | 1.17.1 | Altera arquivos PDF | Acrescenta os rótulos das páginas e dados como o título |
| Source Serif 4, Source Sans 3, Source Code Pro | 5.3.1 dos pacotes delas | Fontes | O livro |

Nenhuma delas é necessária para rodar o exemplo. [Edite este site](/pt-BR/contributing/docs) explica como usá-las.

## O que você não vai encontrar {#what-you-will-not-find}

- **Um banco de dados relacional.** Os eventos são os únicos dados guardados. A aplicação web mantém a lista dela na memória.
- **Um message broker**, como o RabbitMQ. Os serviços ficam sabendo dos eventos pelo próprio KurrentDB.
  [Quando usar um message broker](/pt-BR/beyond/message-brokers) diz quando isso deixa de bastar.
- **Uma biblioteca de event sourcing.** As poucas linhas que gravam e leem eventos estão no repositório, onde você pode
  lê-las.
- **Login.** Quem alcança a aplicação web pode usá-la. [Segurança num sistema de verdade](/pt-BR/beyond/security) trata disso.

var builder = DistributedApplication.CreateBuilder(args);

var eventstore = builder.AddKurrentDB("eventstore", 32113)
    .WithLifetime(ContainerLifetime.Persistent)
    .WithEnvironment("EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP", "true"); // https://github.com/EventStore/EventStore/issues/2640

builder.AddDotnetProject("automated-applicants", "../LoanApplication.EventSourcing.AutomatedApplicants")
    .WithReference(eventstore)
    .WaitFor(eventstore);

builder.AddDotnetProject("credit-check", "../LoanApplication.EventSourcing.CreditCheck")
    .WithReference(eventstore)
    .WaitFor(eventstore);

builder.AddDotnetProject("decision-engine", "../LoanApplication.EventSourcing.DecisionEngine")
    .WithReference(eventstore)
    .WaitFor(eventstore);

builder.AddDotnetProject("underwriting-webapp", "../LoanApplication.EventSourcing.Underwriting.WebApp")
    .WithReference(eventstore)
    .WaitFor(eventstore);

builder.Build().Run();

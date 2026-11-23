using KurrentDB.Client;
using LoanApplication.EventSourcing.DecisionEngine;
using Microsoft.AspNetCore.Builder;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

builder.AddKurrentDBClient("eventstore");
builder.Services.AddSingleton(
    new KurrentDBPersistentSubscriptionsClient(KurrentDBClientSettings.Create(builder.Configuration.GetConnectionString("eventstore")!)));
builder.Services.AddHostedService<DecisionEngineService>();

var app = builder.Build();
app.MapDefaultEndpoints();
app.Run();

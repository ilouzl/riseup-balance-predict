import SwiftUI

struct EnableInstructionsView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Riseup Cashflow")
                    .font(.largeTitle.bold())
                Text("This app adds a Safari extension. The extension puts a balance-forecast button on your RiseUp site.")
                Text("התוסף מוסיף כפתור תחזית יתרה לאתר RiseUp.")
                    .font(.title3)

                Text("On a Mac")
                    .font(.title2.bold())
                Text("Open Safari, then Settings, then Extensions. Turn on Riseup Cashflow Graph. Allow it on input.riseup.co.il. Open RiseUp and use the forecast button.")

                Text("On iPhone or iPad")
                    .font(.title2.bold())
                Text("Open Settings, then Safari, then Extensions. Turn on Riseup Cashflow Graph and allow input.riseup.co.il. You can also use the extensions menu in Safari. Open RiseUp and use the forecast button.")

                Text("The forecast asks for a RiseUp personal access token and keeps that token in Safari on this device. Balances are requested from RiseUp only to draw the chart. This app does not receive the token or the balances.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .padding(24)
            .frame(maxWidth: 640, alignment: .leading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

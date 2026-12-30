import SwiftUI

struct TransformationArt: View {
    let height: CGFloat
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.colorScheme) private var scheme
    @ViewState private var floating = false

    private let blue = Color(red: 0.25, green: 0.47, blue: 0.96)
    private let violet = Color(red: 0.56, green: 0.35, blue: 0.92)

    var body: some View {
        let scale = height / 214
        ZStack {
            Ellipse()
                .fill(violet.opacity(scheme == .dark ? 0.24 : 0.17))
                .frame(width: 213, height: 17)
                .blur(radius: 13)
                .offset(y: 83)
            Ellipse()
                .strokeBorder(LinearGradient(colors: [blue.opacity(0.33), violet.opacity(0.08), violet.opacity(0.54)],
                                            startPoint: .topLeading, endPoint: .bottomTrailing),
                              style: StrokeStyle(lineWidth: 1.1, dash: [4, 5]))
                .frame(width: 286, height: 107)
                .rotationEffect(.degrees(-16))
            Circle().fill(blue.opacity(0.65)).frame(width: 6).offset(x: -128, y: 29)
            Circle().fill(violet.opacity(0.65)).frame(width: 8).offset(x: 116, y: -44)

            sheet(color: blue, shade: Color(red: 0.18, green: 0.29, blue: 0.77), symbol: "mountain.2.fill")
                .rotationEffect(.degrees(-18))
                .offset(x: -55, y: floating ? -19 : -12)
            sheet(color: violet, shade: Color(red: 0.37, green: 0.19, blue: 0.75), symbol: "text.alignleft")
                .rotationEffect(.degrees(15))
                .offset(x: 55, y: floating ? -1 : 7)
            Image(systemName: "arrow.right")
                .font(.system(size: 19, weight: .semibold))
                .foregroundStyle(Color(red: 0.29, green: 0.25, blue: 0.70))
                .frame(width: 42, height: 42)
                .background(.white, in: Circle())
                .shadow(color: .black.opacity(0.16), radius: 8, y: 5)
                .rotationEffect(.degrees(-13))
                .offset(y: -2)
        }
        .frame(width: 310, height: 214)
        .scaleEffect(scale)
        .frame(height: height)
        .task(id: reduceMotion) {
            if reduceMotion {
                floating = false
            } else {
                withAnimation(.easeInOut(duration: 2.7).repeatForever(autoreverses: true)) { floating = true }
            }
        }
    }

    private func sheet(color: Color, shade: Color, symbol: String) -> some View {
        PaperShape()
            .fill(LinearGradient(colors: [color, shade], startPoint: .topLeading, endPoint: .bottomTrailing))
            .overlay {
                PaperShape().strokeBorder(.white.opacity(0.36), lineWidth: 1.2)
            }
            .overlay(alignment: .topTrailing) {
                Path { path in
                    path.move(to: .zero)
                    path.addLine(to: CGPoint(x: 24, y: 24))
                    path.addLine(to: CGPoint(x: 5, y: 24))
                    path.addQuadCurve(to: CGPoint(x: 0, y: 19), control: CGPoint(x: 0, y: 24))
                    path.closeSubpath()
                }
                .fill(.white.opacity(0.35))
                .frame(width: 24, height: 24)
            }
            .overlay {
                Image(systemName: symbol)
                    .font(.system(size: 26, weight: .medium))
                    .foregroundStyle(.white.opacity(0.94))
                    .offset(y: 10)
            }
            .frame(width: 77, height: 99)
            .shadow(color: shade.opacity(0.35), radius: 13, y: 10)
    }
}

private struct PaperShape: InsettableShape {
    var insetAmount: CGFloat = 0

    func path(in rect: CGRect) -> Path {
        let box = rect.insetBy(dx: insetAmount, dy: insetAmount)
        let x = box.minX, y = box.minY, right = box.maxX, bottom = box.maxY
        let r: CGFloat = 11
        return Path { p in
            p.move(to: CGPoint(x: x + r, y: y))
            p.addLine(to: CGPoint(x: right - 24, y: y))
            p.addLine(to: CGPoint(x: right, y: y + 24))
            p.addLine(to: CGPoint(x: right, y: bottom - r))
            p.addQuadCurve(to: CGPoint(x: right - r, y: bottom), control: CGPoint(x: right, y: bottom))
            p.addLine(to: CGPoint(x: x + r, y: bottom))
            p.addQuadCurve(to: CGPoint(x: x, y: bottom - r), control: CGPoint(x: x, y: bottom))
            p.addLine(to: CGPoint(x: x, y: y + r))
            p.addQuadCurve(to: CGPoint(x: x + r, y: y), control: CGPoint(x: x, y: y))
            p.closeSubpath()
        }
    }

    func inset(by amount: CGFloat) -> PaperShape { PaperShape(insetAmount: insetAmount + amount) }
}

import * as fs from "fs";
import * as path from "path";
import { isValidEmailFormat } from "../app/login";

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn() }) }));
jest.mock("firebase/auth", () => ({
  createUserWithEmailAndPassword: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
}));
jest.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));
jest.mock("react-native", () => ({
  Text: "Text",
  TextInput: "TextInput",
  TouchableOpacity: "TouchableOpacity",
  View: "View",
  KeyboardAvoidingView: "KeyboardAvoidingView",
  ScrollView: "ScrollView",
  Platform: { OS: "android" },
  Appearance: {
    getColorScheme: () => "dark",
    addChangeListener: () => ({ remove: jest.fn() }),
  },
}));
jest.mock("react-native-safe-area-context", () => ({ SafeAreaView: "SafeAreaView" }));
jest.mock("../firebase", () => ({ auth: {} }));
jest.mock("../components/ui/PrimaryButton", () => ({ PrimaryButton: "PrimaryButton" }));
jest.mock("../components/ui/SecondaryButton", () => ({ SecondaryButton: "SecondaryButton" }));


describe("Login screen UX & brand identity asset verification", () => {
  it("validates email addresses strictly before calling Firebase Auth", () => {
    expect(isValidEmailFormat("nurse@example.com")).toBe(true);
    expect(isValidEmailFormat("  student.aiims@gov.in  ")).toBe(true);
    expect(isValidEmailFormat("")).toBe(false);
    expect(isValidEmailFormat("nurse@")).toBe(false);
    expect(isValidEmailFormat("nurse@domain")).toBe(false);
    expect(isValidEmailFormat("nurse domain@example.com")).toBe(false);
  });

  it("includes accessible password visibility toggle wired to secureTextEntry", () => {
    const src = fs.readFileSync(path.resolve("app/login.tsx"), "utf8");
    expect(src).toContain("isPasswordVisible");
    expect(src).toContain("secureTextEntry={!isPasswordVisible}");
    expect(src).toContain("toggle-password-visibility");
    expect(src).toContain("eye-off-outline");
    expect(src).toContain("eye-outline");
    expect(src).toContain('accessibilityLabel={isPasswordVisible ? "Hide password" : "Show password"}');
    expect(src).toContain("setIsPasswordVisible(false)");
  });

  it("wires the redesigned Concept 2 icon assets and backup copies cleanly", () => {
    const appJson = JSON.parse(fs.readFileSync(path.resolve("app.json"), "utf8"));
    expect(appJson.expo.icon).toBe("./assets/images/app-icon.png");
    expect(appJson.expo.android.adaptiveIcon.foregroundImage).toBe(
      "./assets/images/android-icon-foreground.png"
    );
    expect(appJson.expo.android.adaptiveIcon.backgroundImage).toBe(
      "./assets/images/android-icon-background.png"
    );
    expect(appJson.expo.android.adaptiveIcon.backgroundColor).toBe("#0B1320");
    expect(fs.existsSync(path.resolve("assets/images/backup/app-icon.png"))).toBe(true);
    expect(fs.existsSync(path.resolve("assets/images/concepts/concept-1-pulse-n.png"))).toBe(true);
    expect(fs.existsSync(path.resolve("assets/images/concepts/concept-2-shield-spark.png"))).toBe(true);
    expect(fs.existsSync(path.resolve("assets/images/concepts/concept-3-neural-book.png"))).toBe(true);
  });
});

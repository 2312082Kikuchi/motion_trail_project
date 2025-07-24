import cv2

# デフォルトのカメラ（通常は0番）を開く
# 複数のカメラがある場合は、1, 2, ... と変えてみる
cap = cv2.VideoCapture(1)   # '0'=内蔵カメラ、'1'=一眼

if not cap.isOpened():
    print("カメラを開けませんでした。カメラが接続されているか、他のアプリで使用されていないか確認してください。")
    exit()

while True:
    # フレーム（画像）を1枚ずつ読み込む
    ret, frame = cap.read()

    # 正しくフレームが読み込めなかった場合
    if not ret:
        print("フレームを読み込めませんでした。終了します。")
        break

    # 読み込んだフレームを表示する
    cv2.imshow('Camera Feed', frame)

    # 'q'キーが押されたらループを抜ける
    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

# カメラを解放し、開いたウィンドウをすべて閉じる
cap.release()
cv2.destroyAllWindows()
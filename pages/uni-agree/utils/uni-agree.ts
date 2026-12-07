export default function(): void {
	const userprotocol: unknown = uni.getStorageSync('userprotocol');
	if(!userprotocol){
		uni.navigateTo({
			url:'/pages/uni-agree/uni-agree',
			animationType:"none"
		})
	}
}
